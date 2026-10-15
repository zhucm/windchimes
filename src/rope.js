export class HangingRope {
  constructor(start, end, length = 1.04, segments = 16, surface = null) {
    this.segmentLength = length / segments;
    this.points = Array.from({ length: segments + 1 }, () => ({}));
    this.reset(start, end, surface);
  }

  reset(start, end, surface = null) {
    const last = this.points.length - 1;
    this.points.forEach((point, index) => {
      const fraction = index / last;
      point.x = start.x + (end.x - start.x) * fraction;
      point.y = start.y + (end.y - start.y) * fraction - 0.18 * Math.sin(Math.PI * fraction);
      point.z = start.z + (end.z - start.z) * fraction;
      point.oldX = point.x;
      point.oldY = point.y;
      point.oldZ = point.z;
    });
    for (let frame = 0; frame < 60; frame++) this.step(1 / 60, start, end, surface);
    this.points.forEach(point => {
      point.oldX = point.x;
      point.oldY = point.y;
      point.oldZ = point.z;
    });
  }

  step(dt, start, end, surface = null, gravity = null) {
    const points = this.points;
    const last = points.length - 1;
    if (Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z) >= this.segmentLength * last - 1e-5) {
      points.forEach((point, index) => {
        const fraction = index / last;
        point.x = start.x + (end.x - start.x) * fraction;
        point.y = start.y + (end.y - start.y) * fraction;
        point.z = start.z + (end.z - start.z) * fraction;
        point.oldX = point.x;
        point.oldY = point.y;
        point.oldZ = point.z;
      });
      return;
    }
    for (let index = 1; index < last; index++) {
      const point = points[index];
      const x = point.x;
      const y = point.y;
      const z = point.z;
      point.x += (x - point.oldX) * 0.985 + (gravity?.x ?? 0) * dt * dt;
      point.y += (y - point.oldY) * 0.985 + (gravity?.y ?? -9.81) * dt * dt;
      point.z += (z - point.oldZ) * 0.985 + (gravity?.z ?? 0) * dt * dt;
      point.oldX = x;
      point.oldY = y;
      point.oldZ = z;
    }

    Object.assign(points[0], start);
    Object.assign(points[last], end);
    for (let iteration = 0; iteration < 12; iteration++) {
      for (let index = 0; index < last; index++) {
        const first = points[index];
        const second = points[index + 1];
        const dx = second.x - first.x;
        const dy = second.y - first.y;
        const dz = second.z - first.z;
        const distance = Math.hypot(dx, dy, dz);
        if (distance < 1e-8) continue;
        const correction = (distance - this.segmentLength) / distance;
        const firstShare = index === 0 ? 0 : index === last - 1 ? 1 : 0.5;
        const secondShare = index === 0 ? 1 : index === last - 1 ? 0 : 0.5;
        first.x += dx * correction * firstShare;
        first.y += dy * correction * firstShare;
        first.z += dz * correction * firstShare;
        second.x -= dx * correction * secondShare;
        second.y -= dy * correction * secondShare;
        second.z -= dz * correction * secondShare;
      }
      if (surface) {
        for (let index = 1; index < last; index++) {
          const point = points[index];
          const normal = surface.normal ?? { x: 0, y: 1, z: 0 };
          const dx = point.x - surface.x;
          const dy = point.y - surface.y;
          const dz = point.z - surface.z;
          const height = dx * normal.x + dy * normal.y + dz * normal.z;
          const radius = Math.hypot(dx - height * normal.x, dy - height * normal.y, dz - height * normal.z);
          if (radius <= surface.radius && height < 0) {
            point.x -= height * normal.x;
            point.y -= height * normal.y;
            point.z -= height * normal.z;
            const oldHeight = (point.oldX - surface.x) * normal.x + (point.oldY - surface.y) * normal.y + (point.oldZ - surface.z) * normal.z;
            point.oldX -= oldHeight * normal.x;
            point.oldY -= oldHeight * normal.y;
            point.oldZ -= oldHeight * normal.z;
          }
        }
      }
    }
  }
}
