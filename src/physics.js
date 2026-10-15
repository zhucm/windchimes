export const TOP_Y = 1.46;
export const CORD_LENGTH = 0.615;
export const TUBE_RADIUS = 0.039;

const GRAVITY = 9.81;
const MAX_TILT = 0.9;
const CONTACT_DISTANCE = TUBE_RADIUS * 2;
const SUPPORT_LENGTH = 0.89;
const MAX_SUPPORT_SWING = 0.62;
const MAX_SUPPORT_LIFT = 0.48;
const SUPPORT_TENSION = 1200;
const SUPPORT_TENSION_DAMPING = 16;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function projectGrab(origin, ray, anchor, radius, branch) {
  const toAnchor = {
    x: anchor.x - origin.x,
    y: anchor.y - origin.y,
    z: anchor.z - origin.z,
  };
  const closestTime = toAnchor.x * ray.x + toAnchor.y * ray.y + toAnchor.z * ray.z;
  const offset = {
    x: origin.x + closestTime * ray.x - anchor.x,
    y: origin.y + closestTime * ray.y - anchor.y,
    z: origin.z + closestTime * ray.z - anchor.z,
  };
  const offsetLength = Math.hypot(offset.x, offset.y, offset.z);
  let point;
  if (offsetLength < radius) {
    const depth = branch * Math.sqrt(radius * radius - offsetLength * offsetLength);
    point = {
      x: offset.x + depth * ray.x,
      y: offset.y + depth * ray.y,
      z: offset.z + depth * ray.z,
    };
  } else {
    const scale = radius / offsetLength;
    point = { x: offset.x * scale, y: offset.y * scale, z: offset.z * scale };
  }
  const horizontal = Math.hypot(point.x, point.z);
  if (point.y > -radius * Math.sqrt(1 - MAX_TILT * MAX_TILT)) {
    const scale = horizontal > 1e-8 ? MAX_TILT / horizontal : 0;
    return { x: point.x * scale, z: point.z * scale };
  }
  return { x: point.x / radius, z: point.z / radius };
}

function limitMotion(chime) {
  const tilt = Math.hypot(chime.x, chime.z);
  if (tilt > MAX_TILT) {
    const scale = MAX_TILT / tilt;
    chime.x *= scale;
    chime.z *= scale;
    const outward = (chime.vx * chime.x + chime.vz * chime.z) / (MAX_TILT * MAX_TILT);
    if (outward > 0) {
      chime.vx -= outward * chime.x;
      chime.vz -= outward * chime.z;
    }
  }
  const speed = Math.hypot(chime.vx, chime.vz);
  if (speed > 1.4) {
    chime.vx *= 1.4 / speed;
    chime.vz *= 1.4 / speed;
  }
}

function horizontalAt(chime, y, vertical) {
  const distance = (chime.anchor.y - y) / vertical;
  return {
    x: chime.anchor.x + chime.x * distance,
    z: chime.anchor.z + chime.z * distance,
    distance,
  };
}

function collide(first, second) {
  const firstVertical = Math.sqrt(1 - first.x * first.x - first.z * first.z);
  const secondVertical = Math.sqrt(1 - second.x * second.x - second.z * second.z);
  const lower = Math.max(
    first.anchor.y - (CORD_LENGTH + first.length) * firstVertical,
    second.anchor.y - (CORD_LENGTH + second.length) * secondVertical
  );
  const upper = Math.min(
    first.anchor.y - CORD_LENGTH * firstVertical,
    second.anchor.y - CORD_LENGTH * secondVertical
  );
  if (lower >= upper) return 0;

  const lowerFirst = horizontalAt(first, lower, firstVertical);
  const lowerSecond = horizontalAt(second, lower, secondVertical);
  const upperFirst = horizontalAt(first, upper, firstVertical);
  const upperSecond = horizontalAt(second, upper, secondVertical);
  const startX = lowerSecond.x - lowerFirst.x;
  const startZ = lowerSecond.z - lowerFirst.z;
  const changeX = upperSecond.x - upperFirst.x - startX;
  const changeZ = upperSecond.z - upperFirst.z - startZ;
  const changeLength = changeX * changeX + changeZ * changeZ;
  const fraction = changeLength > 1e-10
    ? clamp(-(startX * changeX + startZ * changeZ) / changeLength, 0, 1)
    : 0;
  const differenceX = startX + fraction * changeX;
  const differenceZ = startZ + fraction * changeZ;
  const distance = Math.hypot(differenceX, differenceZ);
  if (distance >= CONTACT_DISTANCE) return 0;

  const contactY = lower + fraction * (upper - lower);
  const firstArm = (first.anchor.y - contactY) / firstVertical;
  const secondArm = (second.anchor.y - contactY) / secondVertical;
  const normalX = distance > 1e-6 ? differenceX / distance : 1;
  const normalZ = distance > 1e-6 ? differenceZ / distance : 0;
  const firstInverseInertia = first.dragged ? 0 : 1 / first.inertia;
  const secondInverseInertia = second.dragged ? 0 : 1 / second.inertia;
  const denominator = firstArm * firstArm * firstInverseInertia
    + secondArm * secondArm * secondInverseInertia;
  const relativeSpeed = (
    (second.anchorVX + second.vx * secondArm - first.anchorVX - first.vx * firstArm) * normalX
    + (second.anchorVZ + second.vz * secondArm - first.anchorVZ - first.vz * firstArm) * normalZ
  );
  let intensity = 0;
  if (relativeSpeed < -0.04) {
    const impulse = -1.08 * relativeSpeed / denominator;
    first.vx -= normalX * impulse * firstArm * firstInverseInertia;
    first.vz -= normalZ * impulse * firstArm * firstInverseInertia;
    second.vx += normalX * impulse * secondArm * secondInverseInertia;
    second.vz += normalZ * impulse * secondArm * secondInverseInertia;
    intensity = clamp(-relativeSpeed * 2.8, 0, 1);
  }

  const correction = (CONTACT_DISTANCE - distance) * 0.62 / denominator;
  first.x -= normalX * correction * firstArm * firstInverseInertia;
  first.z -= normalZ * correction * firstArm * firstInverseInertia;
  second.x += normalX * correction * secondArm * secondInverseInertia;
  second.z += normalZ * correction * secondArm * secondInverseInertia;
  return intensity;
}

export class WindChimePhysics {
  constructor(count = 14) {
    this.chimes = Array.from({ length: count }, (_, index) => {
      const angle = index * Math.PI * 2 / count - Math.PI * 0.6;
      const length = 0.82 + index * 0.137;
      const mass = 0.1 + length * 0.16;
      const anchor = { x: Math.cos(angle) * 0.435, y: TOP_Y - 0.055, z: Math.sin(angle) * 0.435 };
      return {
        index,
        anchor: { ...anchor },
        restAnchor: anchor,
        length,
        inertia: mass * (CORD_LENGTH * CORD_LENGTH + CORD_LENGTH * length + length * length / 3),
        effectiveLength: (CORD_LENGTH * CORD_LENGTH + CORD_LENGTH * length + length * length / 3)
          / (CORD_LENGTH + length / 2),
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        anchorVX: 0,
        anchorVY: 0,
        anchorVZ: 0,
        dragged: false,
      };
    });
    this.dragTarget = null;
    this.support = { x: 0, y: 0, z: 0, lift: 0, vx: 0, vy: 0, vz: 0, yaw: 0, yawVelocity: 0, targetX: 0, targetZ: 0, targetLift: 0, dragged: false };
    this.support.normal = { x: 0, y: 1, z: 0 };
    this.transformedAnchor = {};
  }

  reset() {
    this.dragTarget = null;
    Object.assign(this.support, { x: 0, y: 0, z: 0, lift: 0, vx: 0, vy: 0, vz: 0, yaw: 0, yawVelocity: 0, targetX: 0, targetZ: 0, targetLift: 0, dragged: false });
    Object.assign(this.support.normal, { x: 0, y: 1, z: 0 });
    for (const chime of this.chimes) {
      chime.x = chime.z = chime.vx = chime.vz = chime.anchorVX = chime.anchorVY = chime.anchorVZ = 0;
      chime.dragged = false;
      Object.assign(chime.anchor, chime.restAnchor);
    }
  }

  beginSupportDrag() {
    this.support.dragged = true;
    this.support.targetX = this.support.x;
    this.support.targetZ = this.support.z;
    this.support.targetLift = this.support.lift;
  }

  dragSupportTo(x, z, lift = this.support.targetLift) {
    const radius = Math.hypot(x, z);
    const scale = radius > MAX_SUPPORT_SWING ? MAX_SUPPORT_SWING / radius : 1;
    this.support.targetX = x * scale;
    this.support.targetZ = z * scale;
    this.support.targetLift = clamp(lift, 0, MAX_SUPPORT_LIFT);
    return { x: this.support.targetX, z: this.support.targetZ, lift: this.support.targetLift };
  }

  endSupportDrag() {
    this.support.dragged = false;
  }

  beginDrag(index) {
    const chime = this.chimes[index];
    if (!chime) return;
    chime.dragged = true;
    this.dragTarget = { index, x: chime.x, z: chime.z };
  }

  dragTo(x, z) {
    if (!this.dragTarget) return;
    const tilt = Math.hypot(x, z);
    const scale = tilt > MAX_TILT ? MAX_TILT / tilt : 1;
    this.dragTarget.x = x * scale;
    this.dragTarget.z = z * scale;
  }

  endDrag() {
    if (!this.dragTarget) return;
    this.chimes[this.dragTarget.index].dragged = false;
    this.dragTarget = null;
  }

  supportPoint(point, result = {}) {
    const support = this.support;
    const normal = support.normal;
    const x = point.x * Math.cos(support.yaw) + point.z * Math.sin(support.yaw);
    const z = -point.x * Math.sin(support.yaw) + point.z * Math.cos(support.yaw);
    const y = point.y - TOP_Y;
    const projection = (normal.x * x + normal.z * z) / (1 + normal.y);
    result.x = x + normal.x * (y - projection) + support.x;
    result.y = normal.y * y - normal.x * x - normal.z * z + TOP_Y + support.y;
    result.z = z + normal.z * (y - projection) + support.z;
    return result;
  }

  step(dt, wind, time, motion = null, gravity = null) {
    const support = this.support;
    const gx = gravity?.x ?? 0;
    const gy = gravity?.y ?? -GRAVITY;
    const gz = gravity?.z ?? 0;
    const gravityLength = Math.hypot(gx, gy, gz);
    support.normal.x = -gx / gravityLength;
    support.normal.y = -gy / gravityLength;
    support.normal.z = -gz / gravityLength;
    let tension = 0;
    if (support.dragged) {
      support.vx += ((support.targetX - support.x) * 180 - support.vx * 22) * dt;
      support.vz += ((support.targetZ - support.z) * 180 - support.vz * 22) * dt;
      support.vy += ((support.targetLift - support.lift) * 180 - support.vy * 22) * dt;
    } else {
      const vertical = Math.sqrt(SUPPORT_LENGTH ** 2 - support.x ** 2 - support.z ** 2);
      const breeze = wind * (0.38 * Math.sin(time * 0.73) + 0.16 * Math.sin(time * 1.31));
      const direction = time * 0.12;
      support.vx += (gx + gy * support.x / vertical + breeze * Math.cos(direction) - 2.5 * support.vx) * dt;
      support.vz += (gz + gy * support.z / vertical + breeze * Math.sin(direction) - 2.5 * support.vz) * dt;
      if (motion && !this.dragTarget && Number.isFinite(motion.x) && Number.isFinite(motion.z)) {
        const scale = Math.min(1, 16 / (Math.hypot(motion.x, motion.z) || 1));
        support.vx += motion.x * scale * dt;
        support.vz += motion.z * scale * dt;
      }
      if (support.lift > 0) {
        support.vy += (gy - 2.5 * support.vy) * dt;
      } else {
        tension = Math.max(0, -SUPPORT_TENSION * support.lift - SUPPORT_TENSION_DAMPING * support.vy);
        support.vy += tension * dt;
        support.vx += tension * 0.035 * Math.cos(time * 3.1) * dt;
        support.vz += tension * 0.035 * Math.sin(time * 3.1) * dt;
      }
    }
    support.x += support.vx * dt;
    support.z += support.vz * dt;
    support.lift += support.vy * dt;
    if (support.dragged && support.lift < 0) {
      support.lift = 0;
      support.vy = 0;
    } else if (support.lift > MAX_SUPPORT_LIFT) {
      support.lift = MAX_SUPPORT_LIFT;
      support.vy = 0;
    } else if (!support.dragged && Math.abs(support.lift) < 0.003 && Math.abs(support.vy) < 0.15) {
      support.lift = 0;
      support.vy = 0;
    }
    const radius = Math.hypot(support.x, support.z);
    if (radius > MAX_SUPPORT_SWING) {
      support.x *= MAX_SUPPORT_SWING / radius;
      support.z *= MAX_SUPPORT_SWING / radius;
      const outward = (support.vx * support.x + support.vz * support.z) / (MAX_SUPPORT_SWING ** 2);
      if (outward > 0) {
        support.vx -= outward * support.x;
        support.vz -= outward * support.z;
      }
    }
    support.y = SUPPORT_LENGTH - Math.sqrt(SUPPORT_LENGTH ** 2 - support.x ** 2 - support.z ** 2) + support.lift;
    const torque = wind * (0.11 * Math.sin(time * 0.28 + 0.3) + 0.035 * Math.sin(time * 0.51 + 1.1));
    support.yawVelocity += (torque - 0.42 * support.yaw - 0.38 * support.yawVelocity) * dt;
    support.yaw += support.yawVelocity * dt;
    const heading = time * 0.12;
    for (const chime of this.chimes) {
      const rotated = this.supportPoint(chime.restAnchor, this.transformedAnchor);
      const nextX = rotated.x;
      const nextZ = rotated.z;
      const nextVX = (nextX - chime.anchor.x) / dt;
      const nextVZ = (nextZ - chime.anchor.z) / dt;
      const nextY = rotated.y;
      const nextVY = (nextY - chime.anchor.y) / dt;
      const anchorAX = (nextVX - chime.anchorVX) / dt;
      const anchorAY = (nextVY - chime.anchorVY) / dt;
      const anchorAZ = (nextVZ - chime.anchorVZ) / dt;
      chime.anchorVX = nextVX;
      chime.anchorVY = nextVY;
      chime.anchorVZ = nextVZ;
      chime.anchor.x = nextX;
      chime.anchor.y = nextY;
      chime.anchor.z = nextZ;
      if (chime.dragged) {
        const changeX = this.dragTarget.x - chime.x;
        const changeZ = this.dragTarget.z - chime.z;
        const distance = Math.hypot(changeX, changeZ);
        const fraction = distance > 2.4 * dt ? 2.4 * dt / distance : 1;
        chime.vx = changeX * fraction / dt;
        chime.vz = changeZ * fraction / dt;
        chime.x += changeX * fraction;
        chime.z += changeZ * fraction;
        limitMotion(chime);
        continue;
      }
      const gust = Math.max(0.08,
        0.9 + 0.42 * Math.sin(time * 1.13 + chime.index * 1.71)
        + 0.25 * Math.sin(time * 2.48 - chime.index * 0.87)
      );
      const direction = heading + 0.15 * Math.sin(time * 0.9 + chime.index * 0.74);
      const acceleration = wind * 2.2 * gust;
      const effectiveGravity = clamp(-gy + anchorAY, 0, 25);
      const vertical = Math.sqrt(1 - chime.x ** 2 - chime.z ** 2);
      chime.vx += ((gx * vertical - effectiveGravity * chime.x + acceleration * Math.cos(direction) - anchorAX) / chime.effectiveLength - 0.85 * chime.vx) * dt;
      chime.vz += ((gz * vertical - effectiveGravity * chime.z + acceleration * Math.sin(direction) - anchorAZ) / chime.effectiveLength - 0.85 * chime.vz) * dt;
      if (tension > 0) {
        const angle = chime.index * 2.39996 + time * 0.7;
        chime.vx += tension * 0.045 * Math.cos(angle) * dt;
        chime.vz += tension * 0.045 * Math.sin(angle) * dt;
      }
      chime.x += chime.vx * dt;
      chime.z += chime.vz * dt;
      limitMotion(chime);
    }

    const impacts = [];
    for (let iteration = 0; iteration < 2; iteration++) {
      for (let i = 0; i < this.chimes.length; i++) {
        for (let j = i + 1; j < this.chimes.length; j++) {
          const intensity = collide(this.chimes[i], this.chimes[j]);
          if (intensity > 0 && iteration === 0) impacts.push({ first: i, second: j, intensity });
        }
      }
      this.chimes.forEach(limitMotion);
    }
    return impacts;
  }
}
