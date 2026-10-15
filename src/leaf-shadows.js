import * as THREE from 'three';

export class LeafShadows {
  constructor(leaves, light) {
    this.leaves = leaves;
    this.light = light;
    this.matrix = new THREE.Matrix4();
    const geometry = leaves.geometry;
    const position = geometry.attributes.position;
    geometry.computeBoundingBox();
    this.uniforms = {
      leafInverse: { value: Array.from({ length: leaves.count }, () => new THREE.Matrix4()) },
      leafVertices: { value: Array.from({ length: position.count }, (_, index) =>
        new THREE.Vector3().fromBufferAttribute(position, index)) },
      leafTriangles: { value: Array.from({ length: geometry.index.count / 3 }, (_, index) =>
        new THREE.Vector3(...[0, 1, 2].map(offset => geometry.index.getX(index * 3 + offset)))) },
      leafBoundsMin: { value: geometry.boundingBox.min.clone() },
      leafBoundsMax: { value: geometry.boundingBox.max.clone() },
      leafLightDirection: { value: new THREE.Vector3() },
    };
    leaves.material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = 'varying vec3 leafWorldPosition;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
        #include <project_vertex>
        leafWorldPosition = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      `);
      shader.fragmentShader = `
        varying vec3 leafWorldPosition;
        uniform mat4 leafInverse[${leaves.count}];
        uniform vec3 leafVertices[${position.count}];
        uniform vec3 leafTriangles[${geometry.index.count / 3}];
        uniform vec3 leafBoundsMin;
        uniform vec3 leafBoundsMax;
        uniform vec3 leafLightDirection;
        bool leafOccluded() {
          for (int leaf = 0; leaf < ${leaves.count}; leaf++) {
            vec3 origin = (leafInverse[leaf] * vec4(leafWorldPosition, 1.0)).xyz;
            vec3 ray = (leafInverse[leaf] * vec4(leafLightDirection, 0.0)).xyz;
            vec3 safeRay = vec3(ray.x < 0.0 ? min(ray.x, -0.000001) : max(ray.x, 0.000001),
              ray.y < 0.0 ? min(ray.y, -0.000001) : max(ray.y, 0.000001),
              ray.z < 0.0 ? min(ray.z, -0.000001) : max(ray.z, 0.000001));
            vec3 first = (leafBoundsMin - origin) / safeRay;
            vec3 second = (leafBoundsMax - origin) / safeRay;
            vec3 nearPoint = min(first, second);
            vec3 farPoint = max(first, second);
            float nearDistance = max(max(nearPoint.x, nearPoint.y), nearPoint.z);
            float farDistance = min(min(farPoint.x, farPoint.y), farPoint.z);
            if (farDistance < max(nearDistance, 0.001)) continue;
            for (int triangle = 0; triangle < ${geometry.index.count / 3}; triangle++) {
              ivec3 indices = ivec3(leafTriangles[triangle]);
              vec3 a = leafVertices[indices.x];
              vec3 edge1 = leafVertices[indices.y] - a;
              vec3 edge2 = leafVertices[indices.z] - a;
              vec3 crossRay = cross(ray, edge2);
              float determinant = dot(edge1, crossRay);
              if (abs(determinant) < 0.0000001) continue;
              vec3 offset = origin - a;
              float u = dot(offset, crossRay) / determinant;
              if (u < 0.0 || u > 1.0) continue;
              vec3 crossOffset = cross(offset, edge1);
              float v = dot(ray, crossOffset) / determinant;
              if (v < 0.0 || u + v > 1.0) continue;
              if (dot(edge2, crossOffset) / determinant > 0.001) return true;
            }
          }
          return false;
        }
      ` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        if (leafOccluded()) {
          reflectedLight.directDiffuse *= 0.18;
          reflectedLight.directSpecular *= 0.18;
        }
      `);
    };
    leaves.material.customProgramCacheKey = () => 'maple-leaf-shadows';
  }

  update() {
    this.uniforms.leafLightDirection.value.copy(this.light.position).sub(this.light.target.position).normalize();
    for (let index = 0; index < this.leaves.count; index++) {
      this.leaves.getMatrixAt(index, this.matrix);
      this.uniforms.leafInverse.value[index].multiplyMatrices(this.leaves.matrixWorld, this.matrix).invert();
    }
  }
}
