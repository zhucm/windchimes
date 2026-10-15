import * as THREE from 'three';

// Batch real caster triangles, then project them onto the door planes on the GPU.
export class GeometricShadows {
  constructor(scene, visualRoot, door, panels, light, bottom, top) {
    this.sources = [];
    this.matrix = new THREE.Matrix4();
    this.instanceMatrix = new THREE.Matrix4();
    this.point = new THREE.Vector3();
    let vertexCount = 0;
    for (const [root, chime] of [[visualRoot, 1], [door, 0]]) {
      root.traverse(object => {
        if (!object.isMesh || !object.castShadow) return;
        const position = object.geometry.attributes.position;
        const index = object.geometry.index;
        const count = index ? index.count : position.count;
        const instances = object.isInstancedMesh ? object.instanceMatrix.count : 1;
        for (let instance = 0; instance < instances; instance++) {
          this.sources.push({ object, position, index, count, instance, chime, offset: vertexCount,
            previousMatrix: new THREE.Matrix4(), enabled: null });
          vertexCount += count;
        }
      });
    }
    this.vertexCount = vertexCount;
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertexCount * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('casterEnabled', new THREE.BufferAttribute(new Float32Array(vertexCount), 1).setUsage(THREE.DynamicDrawUsage));
    const kinds = new Float32Array(vertexCount);
    for (const source of this.sources) kinds.fill(source.chime, source.offset, source.offset + source.count);
    this.geometry.setAttribute('chime', new THREE.BufferAttribute(kinds, 1));
    this.receivers = [];
    // Match Three.js ShadowMesh's stencil union: overlapping triangles darken only once.
    for (const frame of [true, false]) {
      for (const panel of [...panels].reverse()) {
        const rails = panel.group.children.filter(object => object.isMesh && object.receiveShadow);
        const material = new THREE.ShaderMaterial({
          uniforms: {
            slope: { value: new THREE.Vector2(light.position.x / light.position.z, light.position.y / light.position.z) },
            planeZ: { value: 0 },
            panelX: { value: 0 },
            bounds: { value: new THREE.Vector4(-1.67, bottom, 1.67, top) },
            frames: { value: rails.map(() => new THREE.Vector4()) },
            frameCount: { value: 0 },
            frameOnly: { value: frame },
            allowChime: { value: true },
            shadowColor: { value: new THREE.Color(0x403e3b) },
          },
          defines: { FRAME_COUNT: rails.length },
          vertexShader: `
            attribute float casterEnabled;
            attribute float chime;
            uniform vec2 slope;
            uniform float planeZ;
            uniform bool allowChime;
            varying vec2 projected;
            varying float casterZ;
            varying float enabled;
            varying float isChime;
            void main() {
              vec3 target = vec3(position.xy + (planeZ - position.z) * slope, planeZ);
              projected = target.xy;
              casterZ = position.z;
              enabled = casterEnabled;
              isChime = chime;
              gl_Position = projectionMatrix * viewMatrix * vec4(target, 1.0);
              if (casterEnabled < 0.5 || (!allowChime && chime > 0.5)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            }
          `,
          fragmentShader: `
            uniform float planeZ;
            uniform float panelX;
            uniform vec4 bounds;
            uniform vec4 frames[FRAME_COUNT];
            uniform int frameCount;
            uniform bool frameOnly;
            uniform bool allowChime;
            uniform vec3 shadowColor;
            varying vec2 projected;
            varying float casterZ;
            varying float enabled;
            varying float isChime;
            bool inside(vec2 p, vec4 rect) {
              return p.x >= rect.x && p.y >= rect.y && p.x <= rect.z && p.y <= rect.w;
            }
            void main() {
              if (enabled < 0.5 || casterZ <= planeZ + 0.0005) discard;
              if (!allowChime && isChime > 0.5) discard;
              vec2 local = projected - vec2(panelX, 0.0);
              if (!inside(local, bounds)) discard;
              bool onFrame = false;
              for (int i = 0; i < FRAME_COUNT; i++) {
                if (i >= frameCount) break;
                if (inside(local, frames[i])) onFrame = true;
              }
              if (frameOnly != onFrame) discard;
              gl_FragColor = vec4(shadowColor, 0.25);
              #include <colorspace_fragment>
            }
          `,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          stencilWrite: true,
          stencilFunc: THREE.EqualStencilFunc,
          stencilRef: 0,
          stencilZPass: THREE.IncrementStencilOp,
        });
        const mesh = new THREE.Mesh(this.geometry, material);
        mesh.frustumCulled = false;
        mesh.renderOrder = frame ? 3 : 4;
        mesh.raycast = () => {};
        scene.add(mesh);
        this.receivers.push({ panel, rails, frame, material });
      }
    }
  }

  addCaster(object) {
    const position = object.geometry.attributes.position;
    const index = object.geometry.index;
    const count = index ? index.count : position.count;
    const free = this.sources.find(source => !source.object && source.count === count);
    if (free) {
      Object.assign(free, { object, position, index, enabled: null });
      return;
    }
    const offset = this.vertexCount;
    this.vertexCount += count;
    const attributes = this.geometry.attributes;
    if (this.vertexCount > attributes.casterEnabled.count) {
      const capacity = Math.max(this.vertexCount, attributes.casterEnabled.count + count * 8);
      // Rebuild GPU storage only when the reusable caster slots need more capacity.
      this.geometry.dispose();
      for (const [name, size] of [['position', 3], ['casterEnabled', 1], ['chime', 1]]) {
        const values = new Float32Array(capacity * size);
        values.set(attributes[name].array);
        this.geometry.setAttribute(name, new THREE.BufferAttribute(values, size).setUsage(THREE.DynamicDrawUsage));
      }
    }
    this.geometry.attributes.chime.array.fill(1, offset, offset + count);
    this.geometry.attributes.chime.needsUpdate = true;
    this.geometry.setDrawRange(0, this.vertexCount);
    this.sources.push({ object, position, index, count, instance: 0, chime: 1, offset,
      previousMatrix: new THREE.Matrix4(), enabled: null });
  }

  removeCaster(object) {
    const source = this.sources.find(source => source.object === object);
    if (source) source.object = null;
  }

  update() {
    const positions = this.geometry.attributes.position.array;
    const active = this.geometry.attributes.casterEnabled.array;
    let moved = false;
    let changedVisibility = false;
    for (const source of this.sources) {
      const { object, position, index, count, instance, offset } = source;
      if (!object) {
        if (source.enabled !== false) {
          active.fill(0, offset, offset + count);
          changedVisibility = true;
          source.enabled = false;
        }
        continue;
      }
      const enabled = object.visible && (!object.isInstancedMesh || instance < object.count);
      const changed = enabled !== source.enabled;
      if (changed) {
        active.fill(Number(enabled), offset, offset + count);
        changedVisibility = true;
      }
      source.enabled = enabled;
      if (!enabled) continue;
      this.matrix.copy(object.matrixWorld);
      if (object.isInstancedMesh) {
        object.getMatrixAt(instance, this.instanceMatrix);
        this.matrix.multiply(this.instanceMatrix);
      }
      if (!changed && this.matrix.equals(source.previousMatrix)) continue;
      source.previousMatrix.copy(this.matrix);
      for (let vertex = 0; vertex < count; vertex++) {
        this.point.fromBufferAttribute(position, index ? index.getX(vertex) : vertex).applyMatrix4(this.matrix);
        const target = (offset + vertex) * 3;
        positions[target] = this.point.x;
        positions[target + 1] = this.point.y;
        positions[target + 2] = this.point.z;
      }
      moved = true;
    }
    if (moved) this.geometry.attributes.position.needsUpdate = true;
    if (changedVisibility) this.geometry.attributes.casterEnabled.needsUpdate = true;
    for (const { panel, rails, frame, material } of this.receivers) {
      material.uniforms.planeZ.value = panel.group.position.z + (frame ? 0.093 : 0.024);
      material.uniforms.panelX.value = panel.group.position.x;
      let count = 0;
      for (const rail of rails) {
        if (!rail.visible) continue;
        const rect = material.uniforms.frames.value[count++];
        const { width, height } = rail.geometry.parameters;
        rect.set(rail.position.x - width / 2, rail.position.y - height / 2,
          rail.position.x + width / 2, rail.position.y + height / 2);
      }
      material.uniforms.frameCount.value = count;
    }
  }
}
