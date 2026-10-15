export class MotionInput {
  constructor(onChange, environment = window) {
    this.env = environment;
    const navigator = environment.navigator;
    const appleMotion = /iPhone|iPad|iPod/.test(navigator?.userAgent ?? '')
      || (navigator?.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    // iOS WebKit exposes Core Motion gravity directly; its sign differs from the standard convention.
    this.gravitySign = appleMotion ? 1 : -1;
    this.onChange = onChange;
    this.enabled = false;
    this.pending = false;
    this.paused = false;
    this.force = { x: 0, z: 0 };
    this.sample = { x: 0, y: 0, z: 0 };
    this.gravityForce = { x: 0, y: -9.81, z: 0 };
    this.receive = event => this.read(event);
    this.visibility = () => this.listen(this.enabled && !this.env.document.hidden);
    this.exit = () => this.disable();
    this.env.document.addEventListener('visibilitychange', this.visibility);
    this.env.addEventListener('pagehide', this.exit);
    this.clear();
  }

  clear() {
    this.gravity = null;
    this.lastGravity = -Infinity;
    this.lastSample = -Infinity;
    this.sample.x = this.sample.y = this.sample.z = 0;
    this.received = false;
    this.detected = false;
  }

  report(message = '') {
    this.onChange({ enabled: this.enabled, pending: this.pending, message });
  }

  async enable() {
    if (this.enabled || this.pending) return;
    if (!this.env.isSecureContext) return this.report('摇动需要 HTTPS 页面，仍可拖动风铃');
    const sensor = this.env.DeviceMotionEvent;
    if (!sensor) return this.report('当前设备不支持摇动，仍可拖动风铃');
    this.pending = true;
    this.report();
    try {
      const permission = typeof sensor.requestPermission === 'function'
        ? await sensor.requestPermission() : 'granted';
      if (!this.pending) return;
      this.pending = false;
      if (permission !== 'granted') return this.report('未获得摇动权限，仍可拖动风铃');
      this.enabled = true;
      this.listen(!this.env.document.hidden);
    } catch {
      this.pending = false;
      this.report('无法开启摇动，仍可拖动风铃');
    }
  }

  listen(active) {
    this.env.removeEventListener('devicemotion', this.receive);
    this.env.clearTimeout(this.timeout);
    this.clear();
    if (!active) return;
    this.env.addEventListener('devicemotion', this.receive);
    this.report('等待运动数据，请倾斜或轻摇手机');
    this.timeout = this.env.setTimeout(() => this.disable('未读取到运动数据，仍可拖动风铃'), 3000);
  }

  disable(message = '') {
    this.enabled = this.pending = false;
    this.listen(false);
    this.report(message);
  }

  setPaused(paused) {
    this.paused = paused;
    this.clear();
  }

  read(event) {
    const valid = value => value && ['x', 'y', 'z'].every(axis => Number.isFinite(value[axis]));
    const direct = valid(event.acceleration);
    const source = direct ? event.acceleration : event.accelerationIncludingGravity;
    if (!valid(source)) return;
    this.env.clearTimeout(this.timeout);
    if (!this.received) {
      this.received = true;
      this.report('运动传感器已连接，倾斜跟随重力 · 摇动产生摆动');
    }
    const now = this.env.performance.now();
    const dt = Math.min(Math.max((now - this.lastSample) / 1000, 0.001), 0.1);
    const alpha = 1 - Math.exp(-dt / 0.025);
    const including = event.accelerationIncludingGravity;
    if (valid(including)) {
      const target = direct ? {
        x: including.x - source.x,
        y: including.y - source.y,
        z: including.z - source.z,
      } : including;
      if (!this.gravity) this.gravity = { ...target };
      const gravityAlpha = 1 - Math.exp(-dt / 0.35);
      for (const axis of ['x', 'y', 'z']) this.gravity[axis] += (target[axis] - this.gravity[axis]) * gravityAlpha;
      this.lastGravity = now;
    }
    if (this.paused) {
      this.lastSample = now;
      return;
    }
    for (const axis of ['x', 'y', 'z']) {
      let acceleration = source[axis];
      if (!direct) {
        acceleration -= this.gravity[axis];
      }
      this.sample[axis] += (acceleration - this.sample[axis]) * alpha;
    }
    this.lastSample = now;
  }

  getForce(now) {
    this.force.x = this.force.z = 0;
    if (!this.enabled || this.paused || this.env.document.hidden || now - this.lastSample > 200) return this.force;
    const angle = (this.env.screen?.orientation?.angle ?? this.env.orientation ?? 0) * Math.PI / 180;
    const { x, y } = this.sample;
    const horizontal = x * Math.cos(angle) + y * Math.sin(angle);
    const magnitude = Math.abs(horizontal);
    if (magnitude < 0.65) return this.force;
    const scale = Math.min(16, (magnitude - 0.65) * 4) / magnitude;
    this.force.x = -horizontal * scale;
    if (!this.detected) {
      this.detected = true;
      this.report('已感应摇动，风铃随手机摆动');
    }
    return this.force;
  }

  getGravity(now) {
    const result = this.gravityForce;
    result.x = result.z = 0;
    result.y = -9.81;
    if (!this.enabled || this.env.document.hidden || now - this.lastGravity > 200 || !this.gravity) return result;
    const magnitude = Math.hypot(this.gravity.x, this.gravity.y, this.gravity.z);
    if (magnitude < 1) return result;
    const angle = (this.env.screen?.orientation?.angle ?? this.env.orientation ?? 0) * Math.PI / 180;
    result.x = this.gravitySign * (this.gravity.x * Math.cos(angle) + this.gravity.y * Math.sin(angle)) / magnitude * 9.81;
    result.y = this.gravitySign * (-this.gravity.x * Math.sin(angle) + this.gravity.y * Math.cos(angle)) / magnitude * 9.81;
    result.z = this.gravitySign * this.gravity.z / magnitude * 9.81;
    return result;
  }

  dispose() {
    this.disable();
    this.env.document.removeEventListener('visibilitychange', this.visibility);
    this.env.removeEventListener('pagehide', this.exit);
  }
}

export function mapGravity(input, yaw, pitch, result) {
  const depth = -input.y * Math.sin(pitch) + input.z * Math.cos(pitch);
  result.x = input.x * Math.cos(yaw) + depth * Math.sin(yaw);
  result.z = -input.x * Math.sin(yaw) + depth * Math.cos(yaw);
  const horizontal = Math.hypot(result.x, result.z);
  const scale = Math.min(1, 9.81 * Math.sin(40 * Math.PI / 180) / (horizontal || 1));
  result.x *= scale;
  result.z *= scale;
  result.y = -Math.sqrt(Math.max(0, 9.81 ** 2 - result.x ** 2 - result.z ** 2));
  return result;
}
