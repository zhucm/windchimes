import * as THREE from 'three';

export class FallingLeaves {
  constructor(source, scene, startTime = performance.now()) {
    this.source = source;
    this.scene = scene;
    this.nextDrop = startTime + 60000;
    this.serial = 0;
    this.leaves = [];
    source.geometry.computeBoundingBox();
    this.center = source.geometry.boundingBox.getCenter(new THREE.Vector3());
    this.geometry = source.geometry.clone().translate(-this.center.x, -this.center.y, -this.center.z);
    this.geometry.computeBoundingSphere();
    this.materials = Array.from({ length: source.count }, (_, index) => {
      const material = source.material.clone();
      source.getColorAt(index, material.color);
      return material;
    });
    this.matrix = new THREE.Matrix4();
    this.point = new THREE.Vector3();
    this.rotation = new THREE.Quaternion();
    this.angles = new THREE.Euler();
  }

  spawn() {
    const index = this.serial % this.source.count;
    this.source.updateWorldMatrix(true, false);
    this.source.getMatrixAt(index, this.matrix);
    this.matrix.premultiply(this.source.matrixWorld);
    const mesh = new THREE.Mesh(this.geometry, this.materials[index]);
    this.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.scale.multiplyScalar(0.6 + Math.random() * 0.5);
    mesh.position.copy(this.center).applyMatrix4(this.matrix);
    mesh.raycast = () => {};
    const leaf = { mesh, velocity: new THREE.Vector3(), age: 0,
      phase: this.serial++ * 2.39996, orientation: mesh.quaternion.clone() };
    this.leaves.push(leaf);
    this.scene.add(mesh);
    mesh.updateMatrixWorld(true);
    this.shadows?.addCaster(mesh);
    return leaf;
  }

  dropIfDue(now) {
    if (now < this.nextDrop) return false;
    this.spawn();
    this.nextDrop = now + 60000;
    return true;
  }

  step(dt, wind, time, gravity = { x: 0, y: -9.81, z: 0 }) {
    for (const leaf of this.leaves) {
      leaf.age += dt;
      const phase = leaf.phase;
      const flutter = Math.sin(leaf.age * 3.1 + phase) - Math.sin(phase);
      const airX = wind * (0.65 + 0.25 * Math.sin(time * 0.9 + phase));
      const airZ = wind * 0.35 * Math.sin(time * 0.7 + phase);
      const relativeX = leaf.velocity.x - airX;
      const relativeZ = leaf.velocity.z - airZ;
      const speed = Math.hypot(relativeX, leaf.velocity.y, relativeZ);
      const drag = 4 + 6 * Math.abs(Math.cos(leaf.age * 2.1 + phase));
      const damping = 1 + drag * speed * dt;
      const lift = wind * 0.75 * Math.sin(leaf.age * 3.1 + phase);
      leaf.velocity.x = (leaf.velocity.x + (gravity.x + wind * flutter * 0.7) * dt
        + drag * speed * airX * dt) / damping;
      leaf.velocity.y = (leaf.velocity.y + (gravity.y + lift) * dt) / damping;
      leaf.velocity.z = (leaf.velocity.z + gravity.z * dt + drag * speed * airZ * dt) / damping;
      leaf.mesh.position.addScaledVector(leaf.velocity, dt);
      this.angles.set(flutter * (0.22 + wind * 0.25),
        leaf.age * (0.2 + wind * 0.55), Math.sin(leaf.age * 2.1 + phase) * 0.3 - Math.sin(phase) * 0.3);
      this.rotation.setFromEuler(this.angles);
      leaf.mesh.quaternion.copy(leaf.orientation).multiply(this.rotation);
      leaf.mesh.updateMatrixWorld(true);
    }
  }

  removeBelow(camera) {
    for (let index = this.leaves.length - 1; index >= 0; index--) {
      const mesh = this.leaves[index].mesh;
      this.point.copy(mesh.position).applyMatrix4(camera.matrixWorldInverse);
      const radius = this.geometry.boundingSphere.radius * Math.max(mesh.scale.x, mesh.scale.y, mesh.scale.z);
      if (this.point.y + radius >= camera.bottom) continue;
      this.scene.remove(mesh);
      this.shadows?.removeCaster(mesh);
      this.leaves.splice(index, 1);
    }
  }
}
