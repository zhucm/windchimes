import * as THREE from 'three';

const GAP = 0.008;
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);

export class LeafContact {
  constructor(geometry, poses) {
    this.poses = poses;
    this.local = geometry.attributes.position;
    this.indices = geometry.index.array;
    this.count = this.indices.length / 3;
    this.states = poses.map(() => ({ x: 0, y: 0,
      vertices: new Float64Array(this.local.count * 3), planes: new Float64Array(this.count * 8) }));
    this.clipA = new Float64Array(16);
    this.clipB = new Float64Array(16);
    this.contact = { gap: Infinity };
    poses.forEach(({ transform, node }, index) => {
      transform.position.copy(node);
      this.update(index);
    });
    this.order = poses.map((_, index) => index).sort((a, b) => {
      const depth = index => {
        const matrix = poses[index].transform.matrix.elements;
        return matrix[2] * 0.28 + matrix[14];
      };
      return depth(b) - depth(a);
    });
  }

  update(index) {
    const { transform } = this.poses[index];
    transform.updateMatrix();
    const matrix = transform.matrix.elements;
    const { vertices, planes } = this.states[index];
    for (let vertex = 0; vertex < this.local.count; vertex++) {
      const x = this.local.getX(vertex), y = this.local.getY(vertex), z = this.local.getZ(vertex);
      for (let axis = 0; axis < 3; axis++) {
        vertices[vertex * 3 + axis] = matrix[axis] * x + matrix[axis + 4] * y
          + matrix[axis + 8] * z + matrix[axis + 12];
      }
    }
    for (let triangle = 0; triangle < this.count; triangle++) {
      const a = this.indices[triangle * 3] * 3;
      const b = this.indices[triangle * 3 + 1] * 3;
      const c = this.indices[triangle * 3 + 2] * 3;
      const offset = triangle * 8;
      const dx1 = vertices[b] - vertices[a], dy1 = vertices[b + 1] - vertices[a + 1];
      const dx2 = vertices[c] - vertices[a], dy2 = vertices[c + 1] - vertices[a + 1];
      const dz1 = vertices[b + 2] - vertices[a + 2], dz2 = vertices[c + 2] - vertices[a + 2];
      const determinant = dx1 * dy2 - dy1 * dx2;
      planes[offset] = Math.min(vertices[a], vertices[b], vertices[c]);
      planes[offset + 1] = Math.min(vertices[a + 1], vertices[b + 1], vertices[c + 1]);
      planes[offset + 2] = Math.max(vertices[a], vertices[b], vertices[c]);
      planes[offset + 3] = Math.max(vertices[a + 1], vertices[b + 1], vertices[c + 1]);
      planes[offset + 4] = (dz1 * dy2 - dy1 * dz2) / determinant;
      planes[offset + 5] = (dx1 * dz2 - dz1 * dx2) / determinant;
      planes[offset + 6] = vertices[a + 2] - planes[offset + 4] * vertices[a] - planes[offset + 5] * vertices[a + 1];
      const stem = Math.max(this.local.getX(a / 3), this.local.getX(b / 3), this.local.getX(c / 3)) <= 0.115;
      planes[offset + 7] = stem || Math.abs(determinant) < 1e-8 ? 0 : Math.sign(determinant);
    }
  }

  overlap(first, second, triangleA, triangleB, sign) {
    let input = this.clipA, output = this.clipB, count = 3;
    for (let vertex = 0; vertex < 3; vertex++) {
      const index = this.indices[triangleA * 3 + vertex] * 3;
      input[vertex * 2] = first[index];
      input[vertex * 2 + 1] = first[index + 1];
    }
    for (let edge = 0; edge < 3 && count; edge++) {
      const a = this.indices[triangleB * 3 + edge] * 3;
      const b = this.indices[triangleB * 3 + (edge + 1) % 3] * 3;
      const dx = second[b] - second[a], dy = second[b + 1] - second[a + 1];
      let nextCount = 0;
      let previousX = input[(count - 1) * 2], previousY = input[(count - 1) * 2 + 1];
      let previous = sign * (dx * (previousY - second[a + 1]) - dy * (previousX - second[a]));
      for (let vertex = 0; vertex < count; vertex++) {
        const x = input[vertex * 2], y = input[vertex * 2 + 1];
        const distance = sign * (dx * (y - second[a + 1]) - dy * (x - second[a]));
        if ((distance >= 0) !== (previous >= 0)) {
          const fraction = previous / (previous - distance);
          output[nextCount * 2] = previousX + (x - previousX) * fraction;
          output[nextCount++ * 2 + 1] = previousY + (y - previousY) * fraction;
        }
        if (distance >= 0) {
          output[nextCount * 2] = x;
          output[nextCount++ * 2 + 1] = y;
        }
        previousX = x; previousY = y; previous = distance;
      }
      [input, output] = [output, input];
      count = nextCount;
    }
    return { points: input, count };
  }

  measure(front, back) {
    const a = this.states[front], b = this.states[back];
    const result = this.contact;
    result.gap = Infinity;
    for (let first = 0; first < this.count; first++) {
      const p = first * 8;
      if (!a.planes[p + 7]) continue;
      for (let second = 0; second < this.count; second++) {
        const q = second * 8;
        if (!b.planes[q + 7] || a.planes[p] > b.planes[q + 2] || a.planes[p + 2] < b.planes[q]
          || a.planes[p + 1] > b.planes[q + 3] || a.planes[p + 3] < b.planes[q + 1]) continue;
        const overlap = this.overlap(a.vertices, b.vertices, first, second, b.planes[q + 7]);
        if (overlap.count < 3) continue;
        for (let vertex = 0; vertex < overlap.count; vertex++) {
          const x = overlap.points[vertex * 2], y = overlap.points[vertex * 2 + 1];
          const frontZ = a.planes[p + 4] * x + a.planes[p + 5] * y + a.planes[p + 6];
          const backZ = b.planes[q + 4] * x + b.planes[q + 5] * y + b.planes[q + 6];
          if (frontZ - backZ >= result.gap) continue;
          Object.assign(result, { gap: frontZ - backZ, x, y, frontZ, backZ,
            frontX: a.planes[p + 4], frontY: a.planes[p + 5], backX: b.planes[q + 4], backY: b.planes[q + 5] });
        }
      }
    }
    return result;
  }

  resolve(dt) {
    this.poses.forEach(({ transform }, index) => {
      const state = this.states[index];
      state.x *= Math.exp(-dt * 2);
      state.y *= Math.exp(-dt * 2);
      transform.rotateOnWorldAxis(X_AXIS, state.x);
      transform.rotateOnWorldAxis(Y_AXIS, state.y);
      this.update(index);
    });
    for (let iteration = 0; iteration < 40; iteration++) {
      let touching = false;
      for (let first = 0; first < this.order.length; first++) {
        for (let second = first + 1; second < this.order.length; second++) {
          const front = this.order[first], back = this.order[second];
          const contact = this.measure(front, back);
          if (contact.gap >= GAP - 0.0001) continue;
          touching = true;
          const frontNode = this.poses[front].node, backNode = this.poses[back].node;
          const fx = contact.y - frontNode.y + contact.frontY * (contact.frontZ - frontNode.z);
          const fy = -(contact.x - frontNode.x) - contact.frontX * (contact.frontZ - frontNode.z);
          const bx = -(contact.y - backNode.y + contact.backY * (contact.backZ - backNode.z));
          const by = contact.x - backNode.x + contact.backX * (contact.backZ - backNode.z);
          const magnitude = fx * fx + fy * fy + bx * bx + by * by;
          if (magnitude < 0.0001) continue;
          const force = Math.min(0.08 / Math.sqrt(magnitude), (GAP - contact.gap) * 0.85 / magnitude);
          for (const [index, x, y] of [[front, fx * force, fy * force], [back, bx * force, by * force]]) {
            this.states[index].x += x;
            this.states[index].y += y;
            this.poses[index].transform.rotateOnWorldAxis(X_AXIS, x);
            this.poses[index].transform.rotateOnWorldAxis(Y_AXIS, y);
            this.update(index);
          }
        }
      }
      if (!touching) break;
    }
  }
}
