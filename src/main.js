import * as THREE from 'three';
import { ChimeAudio } from './audio.js';
import { WindChimePhysics, TOP_Y, CORD_LENGTH, TUBE_RADIUS, projectGrab } from './physics.js';
import { HangingRope } from './rope.js';

const sceneElement = document.querySelector('#scene');
const introElement = document.querySelector('.intro');
const windInput = document.querySelector('#wind');
const windValue = document.querySelector('#wind-value');
const toneButtons = document.querySelectorAll('.tone-option');
const resetButton = document.querySelector('#reset-scene');
const soundToggle = document.querySelector('#sound-toggle');
const soundLabel = document.querySelector('#sound-label');
const audio = new ChimeAudio();
const physics = new WindChimePhysics();

const scene = new THREE.Scene();
const visualRoot = new THREE.Group();
scene.add(visualRoot);
const camera = new THREE.OrthographicCamera();
const cameraTarget = new THREE.Vector3(0, -0.43, 0);
let cameraYaw = 0;
let cameraPitch = 0.18;
function updateCamera() {
  camera.position.set(
    10 * Math.sin(cameraYaw) * Math.cos(cameraPitch),
    cameraTarget.y + 10 * Math.sin(cameraPitch),
    10 * Math.cos(cameraYaw) * Math.cos(cameraPitch)
  );
  camera.lookAt(cameraTarget);
  camera.updateMatrixWorld();
}
updateCamera();
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.55;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
sceneElement.append(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xfff8ec, 0x967a62, 2.25));
const keyLight = new THREE.DirectionalLight(0xfff2de, 3.2);
keyLight.position.set(-2, 3.2, 5.5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(4096, 4096);
keyLight.shadow.camera.left = -4.5;
keyLight.shadow.camera.right = 4.5;
keyLight.shadow.camera.top = 5.5;
keyLight.shadow.camera.bottom = -5.5;
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 20;
keyLight.shadow.intensity = 0.72;
keyLight.shadow.normalBias = 0.012;
keyLight.shadow.radius = 2;
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0xffe5bf, 2.1);
rimLight.position.set(3, 2, -4);
scene.add(rimLight);

const glassZ = -2.72;
const doorBottom = -5.4;
const doorTop = 3.8;
const doorHeight = doorTop - doorBottom;
const doorCenter = (doorTop + doorBottom) / 2;

const door = new THREE.Group();
const frameMaterial = new THREE.MeshStandardMaterial({ color: 0xb8a184, roughness: 0.77 });
const frameEdge = new THREE.MeshStandardMaterial({ color: 0xd2bea1, roughness: 0.72 });
const frameJoint = new THREE.MeshStandardMaterial({ color: 0x927b60, roughness: 0.84 });
const glassMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xaed3eb, roughness: 0.045, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.035,
  transparent: true, opacity: 0.36, depthWrite: false, side: THREE.DoubleSide,
});
const glassShadowMaterial = new THREE.ShadowMaterial({ color: 0x403e3b, opacity: 0.47, side: THREE.DoubleSide, depthWrite: false });
const reflectionCanvas = document.createElement('canvas');
reflectionCanvas.width = 256;
reflectionCanvas.height = 4;
const reflectionContext = reflectionCanvas.getContext('2d');
const reflectionGradient = reflectionContext.createLinearGradient(0, 0, 256, 0);
reflectionGradient.addColorStop(0, 'rgba(255,255,255,0.03)');
reflectionGradient.addColorStop(0.18, 'rgba(255,255,255,0.2)');
reflectionGradient.addColorStop(0.29, 'rgba(255,255,255,0.015)');
reflectionGradient.addColorStop(0.72, 'rgba(255,255,255,0.015)');
reflectionGradient.addColorStop(0.82, 'rgba(255,255,255,0.15)');
reflectionGradient.addColorStop(1, 'rgba(255,255,255,0.025)');
reflectionContext.fillStyle = reflectionGradient;
reflectionContext.fillRect(0, 0, 256, 4);
const reflectionMaterial = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(reflectionCanvas), transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
const handleMaterial = new THREE.MeshStandardMaterial({ color: 0xd8e0dc, metalness: 0.64, roughness: 0.2 });
const handleGripMaterial = new THREE.MeshStandardMaterial({ color: 0x82918d, metalness: 0.55, roughness: 0.48 });
const handleGripGeometry = new THREE.BoxGeometry(0.073, 0.006, 0.003);

function addFrame(panel, width, height, x, y, material = frameMaterial) {
  const rail = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.075), material);
  rail.position.set(x, y, 0.055);
  rail.castShadow = true;
  rail.receiveShadow = true;
  rail.userData.panel = panel;
  panel.group.add(rail);
  return rail;
}

const panels = [-1, 1].map((side) => {
  const group = new THREE.Group();
  group.position.set(side * 1.67, 0, glassZ + (side === 1 ? 0.055 : 0));
  const panel = { group, side, offset: 0 };
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(3.34, doorHeight), glassMaterial);
  glass.position.y = doorCenter;
  glass.userData.panel = panel;
  group.add(glass);
  const shadowReceiver = new THREE.Mesh(new THREE.PlaneGeometry(3.34, doorHeight), glassShadowMaterial);
  shadowReceiver.position.set(0, doorCenter, 0.024);
  shadowReceiver.receiveShadow = true;
  shadowReceiver.raycast = () => {};
  group.add(shadowReceiver);
  const reflection = new THREE.Mesh(new THREE.PlaneGeometry(3.27, doorHeight - 0.08), reflectionMaterial);
  reflection.position.set(0, doorCenter, 0.012);
  reflection.raycast = () => {};
  group.add(reflection);
  for (let column = -1; column <= 1; column++) {
    addFrame(panel, Math.abs(column) === 1 ? 0.08 : 0.032, doorHeight + 0.04, column * 1.67, doorCenter, Math.abs(column) === 1 ? frameEdge : frameMaterial);
  }
  panel.rowFrames = [5, 8].map((rowCount) => {
    const frames = [];
    for (let row = 0; row <= rowCount; row++) {
      const y = doorBottom + row * doorHeight / rowCount;
      if (row === 0 || row === rowCount) {
        frames.push(addFrame(panel, 3.34, 0.08, 0, y));
        continue;
      }
      for (const side of [-1, 1]) {
        frames.push(addFrame(panel, 1.602, 0.032, side * 0.823, y));
        frames.push(addFrame(panel, 0.006, 0.032, side * 0.019, y, frameJoint));
        frames.push(addFrame(panel, 0.006, 0.032, side * 1.627, y, frameJoint));
      }
    }
    return frames;
  });
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.6, 0.035), handleMaterial);
  handle.position.set(-side * 1.48, -0.32, 0.101);
  handle.castShadow = true;
  handle.userData.panel = panel;
  for (let ridgeIndex = -3; ridgeIndex <= 3; ridgeIndex++) {
    const ridge = new THREE.Mesh(handleGripGeometry, handleGripMaterial);
    ridge.position.set(0, ridgeIndex * 0.024, 0.02);
    ridge.castShadow = true;
    ridge.raycast = () => {};
    handle.add(ridge);
  }
  group.add(handle);
  door.add(group);
  return panel;
});
let defaultLeftDoorOffset = 0;
scene.add(door);

const wood = new THREE.MeshStandardMaterial({ color: 0x76503b, roughness: 0.48, metalness: 0.02 });
const woodTop = new THREE.MeshStandardMaterial({ color: 0x986c4e, roughness: 0.58, metalness: 0.02 });
const tubeMaterials = {
  copper: {
    shell: new THREE.MeshStandardMaterial({ color: 0xb77849, metalness: 0.9, roughness: 0.23, side: THREE.DoubleSide }),
    rim: new THREE.MeshStandardMaterial({ color: 0xd79b65, metalness: 0.9, roughness: 0.2 }),
  },
  silver: {
    shell: new THREE.MeshStandardMaterial({ color: 0xd1d8df, metalness: 0.96, roughness: 0.12, side: THREE.DoubleSide }),
    rim: new THREE.MeshStandardMaterial({ color: 0xf1f5f8, metalness: 0.93, roughness: 0.1 }),
  },
  glass: {
    shell: new THREE.MeshPhysicalMaterial({ color: 0x91c5cc, metalness: 0, roughness: 0.08, clearcoat: 1, ior: 1.47, transparent: true, opacity: 0.48, depthWrite: false, side: THREE.DoubleSide }),
    rim: new THREE.MeshPhysicalMaterial({ color: 0xc7f3f0, metalness: 0, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.72, depthWrite: false }),
  },
  aluminum: {
    shell: new THREE.MeshStandardMaterial({ color: 0xaab8bf, metalness: 0.78, roughness: 0.48, side: THREE.DoubleSide }),
    rim: new THREE.MeshStandardMaterial({ color: 0xe2e7e7, metalness: 0.73, roughness: 0.35 }),
  },
  crystal: {
    shell: new THREE.MeshPhysicalMaterial({ color: 0xe4f3ff, metalness: 0, roughness: 0.025, clearcoat: 1, ior: 1.54, transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide }),
    rim: new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.02, clearcoat: 1, transparent: true, opacity: 0.88, depthWrite: false }),
  },
};
const sparkleCanvas = document.createElement('canvas');
sparkleCanvas.width = sparkleCanvas.height = 64;
const sparkleContext = sparkleCanvas.getContext('2d');
const sparkleGradient = sparkleContext.createRadialGradient(32, 32, 1, 32, 32, 31);
sparkleGradient.addColorStop(0, 'rgba(255,255,255,1)');
sparkleGradient.addColorStop(0.3, 'rgba(255,255,255,0.9)');
sparkleGradient.addColorStop(1, 'rgba(255,255,255,0)');
sparkleContext.fillStyle = sparkleGradient;
sparkleContext.fillRect(0, 0, 64, 64);
const sparkleTexture = new THREE.CanvasTexture(sparkleCanvas);
const cordMaterial = new THREE.LineBasicMaterial({ color: 0x8c725d, transparent: true, opacity: 0.78 });
const hangerMaterial = new THREE.LineBasicMaterial({ color: 0x906f58, transparent: true, opacity: 0.9 });

function makeCord(material) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const line = new THREE.Line(geometry, material);
  visualRoot.add(line);
  return line;
}

function updateCord(line, start, end) {
  const values = line.geometry.attributes.position.array;
  values.set([start.x, start.y, start.z, end.x, end.y, end.z]);
  line.geometry.attributes.position.needsUpdate = true;
  line.geometry.computeBoundingSphere();
}

function updateRopeLine(line, rope) {
  const values = line.geometry.attributes.position.array;
  rope.points.forEach((point, index) => values.set([point.x, point.y, point.z], index * 3));
  line.geometry.attributes.position.needsUpdate = true;
  line.geometry.computeBoundingSphere();
}

function resize() {
  const width = sceneElement.clientWidth;
  const height = sceneElement.clientHeight;
  const mobile = width < 760;
  panels.forEach(panel => panel.rowFrames.forEach((frames, index) => {
    frames.forEach(frame => { frame.visible = index === Number(mobile); });
  }));
  const viewHeight = mobile ? 6.75 : 4.95;
  cameraTarget.y = mobile ? -1.2 : -0.43;
  updateCamera();
  const aspect = width / height;
  camera.left = -viewHeight * aspect / 2;
  camera.right = viewHeight * aspect / 2;
  camera.top = viewHeight / 2;
  camera.bottom = -viewHeight / 2;
  camera.updateProjectionMatrix();
  const leftEdgeFraction = mobile ? 0.27
    : (introElement.getBoundingClientRect().right - sceneElement.getBoundingClientRect().left + 40) / width;
  const nextDefaultLeftDoorOffset = THREE.MathUtils.clamp(
    camera.left + (camera.right - camera.left) * leftEdgeFraction + 3.34, 0, 3
  );
  if (panels[0].offset === defaultLeftDoorOffset) {
    panels[0].offset = nextDefaultLeftDoorOffset;
    panels[0].group.position.x = -1.67 + nextDefaultLeftDoorOffset;
  }
  defaultLeftDoorOffset = nextDefaultLeftDoorOffset;
  renderer.setSize(width, height);
}
window.addEventListener('resize', resize);
resize();

const windLabels = value => value < 8 ? '静止' : value < 34 ? '轻风' : value < 68 ? '微风' : '阵风';
function updateWindLabel() {
  const value = Number(windInput.value);
  windValue.textContent = windLabels(value);
  windInput.setAttribute('aria-valuetext', windLabels(value));
  windInput.style.setProperty('--fill', `${value}%`);
}
windInput.addEventListener('input', updateWindLabel);
updateWindLabel();
let toneTransition = null;
toneButtons.forEach(button => button.addEventListener('click', () => {
  const tone = button.dataset.tone;
  if (tone === audio.timbre) return;
  audio.setTimbre(tone);
  toneTransition = { tone, start: performance.now(), switched: new Set() };
  const finish = tubeMaterials[tone];
  tubeMeshes.forEach(({ effectRing, effectAura, effectSparks }) => {
    effectRing.material.color.copy(finish.shell.color);
    effectAura.material.color.copy(finish.shell.color);
    effectSparks.material.color.copy(finish.rim.color);
    effectRing.visible = false;
    effectAura.visible = false;
    effectSparks.visible = false;
  });
  toneButtons.forEach(option => option.setAttribute('aria-pressed', String(option === button)));
}));
soundToggle.addEventListener('click', async () => {
  const enabled = await audio.toggle();
  soundToggle.setAttribute('aria-pressed', String(enabled));
  soundLabel.textContent = enabled ? '声音已开启' : '开启声音';
});

const topGroup = new THREE.Group();
topGroup.position.y = TOP_Y;
const topSide = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.11, 64), wood);
const topFace = new THREE.Mesh(new THREE.CircleGeometry(0.505, 64), woodTop);
topFace.rotation.x = -Math.PI / 2;
topFace.position.y = 0.057;
const topTrim = new THREE.Mesh(new THREE.TorusGeometry(0.505, 0.011, 8, 64), woodTop);
topTrim.rotation.x = Math.PI / 2;
topTrim.position.y = -0.025;
topGroup.add(topSide, topFace, topTrim);
topGroup.traverse(object => {
  object.userData.isTop = true;
  if (object.isMesh) object.castShadow = true;
});
visualRoot.add(topGroup);

function hangerJunction() {
  return { x: physics.support.x, y: 2.35 + physics.support.y - physics.support.lift * 0.75, z: physics.support.z };
}
function hangerSurface() {
  return { x: physics.support.x, y: TOP_Y + 0.06 + physics.support.y, z: physics.support.z, radius: 0.52 };
}
function hangerEnd(point) {
  const cosine = Math.cos(physics.support.yaw);
  const sine = Math.sin(physics.support.yaw);
  return {
    x: point.x * cosine + point.z * sine + physics.support.x,
    y: point.y + physics.support.y,
    z: -point.x * sine + point.z * cosine + physics.support.z,
  };
}
const hangerCords = [];
for (let i = 0; i < 3; i++) {
  const angle = i * Math.PI * 2 / 3 + Math.PI / 6;
  const point = { x: Math.cos(angle) * 0.43, y: TOP_Y + 0.063, z: Math.sin(angle) * 0.43 };
  const rope = new HangingRope(hangerJunction(), hangerEnd(point), Math.hypot(point.x, point.y - 2.35, point.z), 16, hangerSurface());
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rope.points.length * 3), 3));
  const line = new THREE.Line(geometry, hangerMaterial);
  visualRoot.add(line);
  updateRopeLine(line, rope);
  hangerCords.push({ line, rope, point });
}

const tubeMeshes = physics.chimes.map(chime => {
  const pivot = new THREE.Group();
  pivot.position.set(chime.anchor.x, chime.anchor.y, chime.anchor.z);
  const tubeMesh = new THREE.Group();
  tubeMesh.position.y = -CORD_LENGTH - chime.length / 2;
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(TUBE_RADIUS, TUBE_RADIUS, chime.length, 18, 1, true), tubeMaterials.copper.shell);
  shell.castShadow = true;
  const rimGeometry = new THREE.TorusGeometry(TUBE_RADIUS - 0.001, 0.004, 6, 18);
  const upperRim = new THREE.Mesh(rimGeometry, tubeMaterials.copper.rim);
  const lowerRim = new THREE.Mesh(rimGeometry, tubeMaterials.copper.rim);
  upperRim.rotation.x = lowerRim.rotation.x = Math.PI / 2;
  upperRim.position.y = chime.length / 2;
  lowerRim.position.y = -chime.length / 2;
  const effectRing = new THREE.Mesh(
    new THREE.TorusGeometry(TUBE_RADIUS + 0.035, 0.012, 8, 28),
    new THREE.MeshBasicMaterial({ color: tubeMaterials.copper.shell.color, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false })
  );
  effectRing.rotation.x = Math.PI / 2;
  effectRing.visible = false;
  effectRing.raycast = () => {};
  effectRing.renderOrder = 10;
  const effectAura = new THREE.Mesh(
    new THREE.CylinderGeometry(TUBE_RADIUS + 0.014, TUBE_RADIUS + 0.014, chime.length, 18, 1, true),
    new THREE.MeshBasicMaterial({ color: tubeMaterials.copper.shell.color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
  );
  effectAura.visible = false;
  effectAura.raycast = () => {};
  const sparkGeometry = new THREE.BufferGeometry();
  sparkGeometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0.09, 0, 0, -0.09, 0, 0, 0, 0, 0.09, 0, 0, -0.09,
    0.065, 0.025, 0.065, -0.065, -0.025, -0.065,
  ], 3));
  const effectSparks = new THREE.Points(sparkGeometry, new THREE.PointsMaterial({ color: tubeMaterials.copper.rim.color, map: sparkleTexture, size: 13, sizeAttenuation: false, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false }));
  effectSparks.visible = false;
  effectSparks.raycast = () => {};
  effectSparks.renderOrder = 11;
  tubeMesh.add(shell, upperRim, lowerRim, effectAura, effectRing, effectSparks);
  tubeMesh.traverse(object => { object.userData.chimeIndex = chime.index; });
  pivot.add(tubeMesh);
  visualRoot.add(pivot);
  return { pivot, shell, upperRim, lowerRim, effectRing, effectAura, effectSparks, cord: makeCord(cordMaterial) };
});

const shadowAxis = new THREE.Vector3(0, 1, 0);
const shadowDirection = new THREE.Vector3();
const ropeShadowObject = new THREE.Object3D();
const ropeShadowCapacity = hangerCords.reduce((count, { rope }) => count + rope.points.length - 1, physics.chimes.length);
const ropeShadowGeometry = new THREE.CylinderGeometry(0.004, 0.004, 1, 5);
const ropeShadowMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const ropeShadows = new THREE.InstancedMesh(ropeShadowGeometry, ropeShadowMaterial, ropeShadowCapacity);
ropeShadows.count = 0;
ropeShadows.castShadow = true;
ropeShadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
ropeShadows.frustumCulled = false;
ropeShadows.raycast = () => {};
visualRoot.add(ropeShadows);
function appendRopeShadow(start, end) {
  shadowDirection.set(end.x - start.x, end.y - start.y, end.z - start.z);
  const length = shadowDirection.length();
  if (length < 0.003) return;
  ropeShadowObject.position.set((start.x + end.x) / 2, (start.y + end.y) / 2, (start.z + end.z) / 2);
  ropeShadowObject.scale.set(1, length, 1);
  ropeShadowObject.quaternion.setFromUnitVectors(shadowAxis, shadowDirection.normalize());
  ropeShadowObject.updateMatrix();
  ropeShadows.setMatrixAt(ropeShadows.count++, ropeShadowObject.matrix);
}

function animateToneChange(now) {
  if (!toneTransition) return;
  const elapsed = now - toneTransition.start;
  const finish = tubeMaterials[toneTransition.tone];
  tubeMeshes.forEach(({ shell, upperRim, lowerRim, effectRing, effectAura, effectSparks }, index) => {
    const progress = (elapsed - index * 45) / 850;
    if (progress >= 0.5 && !toneTransition.switched.has(index)) {
      shell.material = finish.shell;
      upperRim.material = lowerRim.material = finish.rim;
      toneTransition.switched.add(index);
    }
    effectRing.visible = progress >= 0 && progress < 1;
    effectAura.visible = effectRing.visible;
    effectSparks.visible = effectRing.visible;
    if (effectRing.visible) {
      const wave = Math.sin(Math.PI * progress);
      effectRing.position.y = physics.chimes[index].length * (0.5 - progress);
      effectRing.material.opacity = (finish.shell.transparent ? 0.72 : 0.95) * wave;
      effectAura.material.opacity = (finish.shell.transparent ? 0.24 : 0.38) * wave;
      effectSparks.position.y = effectRing.position.y;
      effectSparks.rotation.y = progress * Math.PI * 4 + index;
      effectSparks.material.opacity = 0.95 * wave;
    }
  });
  if (elapsed >= 850 + (tubeMeshes.length - 1) * 45) toneTransition = null;
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const cameraRight = new THREE.Vector3();
const cameraUp = new THREE.Vector3();
const pickTargets = [topGroup, ...tubeMeshes.map(({ pivot }) => pivot), ...panels.map(({ group }) => group)];
let drag = null;

function castPointer(event) {
  const bounds = renderer.domElement.getBoundingClientRect();
  pointer.set(
    (event.clientX - bounds.left) / bounds.width * 2 - 1,
    -(event.clientY - bounds.top) / bounds.height * 2 + 1
  );
  raycaster.setFromCamera(pointer, camera);
  visualRoot.updateMatrixWorld(true);
  door.updateMatrixWorld(true);
  return raycaster.intersectObjects(pickTargets, true);
}

sceneElement.addEventListener('pointerdown', event => {
  if (drag || (event.pointerType === 'mouse' && event.button !== 0)) return;
  const hit = castPointer(event)[0];
  if (hit?.object.userData.isTop) {
    drag = {
      mode: 'support', pointerId: event.pointerId, x: event.clientX, y: event.clientY,
      supportX: physics.support.x, supportZ: physics.support.z, supportLift: physics.support.lift,
    };
    physics.beginSupportDrag();
  } else if (hit) {
    if (hit.object.userData.panel) {
      const panel = hit.object.userData.panel;
      drag = { mode: 'door', pointerId: event.pointerId, panel, x: event.clientX, offset: panel.offset };
    } else {
      const index = hit.object.userData.chimeIndex;
      const anchor = physics.chimes[index].anchor;
      const offset = new THREE.Vector3(hit.point.x - anchor.x, hit.point.y - anchor.y, hit.point.z - anchor.z);
      drag = {
        mode: 'tube', pointerId: event.pointerId, index,
        distance: offset.length(),
        branch: Math.sign(offset.dot(raycaster.ray.direction)) || -1,
      };
      physics.beginDrag(index);
    }
  } else {
    drag = { mode: 'orbit', pointerId: event.pointerId, x: event.clientX, y: event.clientY };
  }
  sceneElement.setPointerCapture(event.pointerId);
  sceneElement.classList.add('is-dragging');
  event.preventDefault();
});

sceneElement.addEventListener('pointermove', event => {
  if (!drag || event.pointerId !== drag.pointerId) return;
  if (drag.mode === 'orbit') {
    cameraYaw -= (event.clientX - drag.x) * 0.008;
    cameraPitch = THREE.MathUtils.clamp(cameraPitch + (event.clientY - drag.y) * 0.008, -1.25, 1.25);
    drag.x = event.clientX;
    drag.y = event.clientY;
    updateCamera();
  } else if (drag.mode === 'support') {
    const unitsPerPixel = (camera.right - camera.left) / renderer.domElement.clientWidth;
    cameraRight.setFromMatrixColumn(camera.matrixWorld, 0);
    cameraUp.setFromMatrixColumn(camera.matrixWorld, 1);
    const movement = (event.clientX - drag.x) * unitsPerPixel;
    const target = physics.dragSupportTo(
      drag.supportX + cameraRight.x * movement,
      drag.supportZ + cameraRight.z * movement,
      drag.supportLift - (event.clientY - drag.y) * unitsPerPixel / Math.max(0.3, cameraUp.y)
    );
    drag.supportX = target.x;
    drag.supportZ = target.z;
    drag.supportLift = target.lift;
    drag.x = event.clientX;
    drag.y = event.clientY;
  } else if (drag.mode === 'door') {
    const unitsPerPixel = (camera.right - camera.left) / renderer.domElement.clientWidth;
    cameraRight.setFromMatrixColumn(camera.matrixWorld, 0);
    const movement = (event.clientX - drag.x) * unitsPerPixel * cameraRight.x;
    const panel = drag.panel;
    panel.offset = THREE.MathUtils.clamp(drag.offset + movement, panel.side === -1 ? 0 : -3, panel.side === -1 ? 3 : 0);
    panel.group.position.x = panel.side * 1.67 + panel.offset;
  } else {
    castPointer(event);
    const target = projectGrab(
      raycaster.ray.origin, raycaster.ray.direction,
      physics.chimes[drag.index].anchor, drag.distance, drag.branch
    );
    physics.dragTo(target.x, target.z);
  }
  event.preventDefault();
});

function finishDrag(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  if (drag.mode === 'tube') physics.endDrag();
  if (drag.mode === 'support') physics.endSupportDrag();
  drag = null;
  sceneElement.classList.remove('is-dragging');
  if (sceneElement.hasPointerCapture(event.pointerId)) sceneElement.releasePointerCapture(event.pointerId);
}
sceneElement.addEventListener('pointerup', finishDrag);
sceneElement.addEventListener('pointercancel', finishDrag);
sceneElement.addEventListener('lostpointercapture', finishDrag);
resetButton.addEventListener('click', () => {
  if (drag) finishDrag({ pointerId: drag.pointerId });
  physics.reset();
  panels.forEach(panel => {
    panel.offset = panel.side === -1 ? defaultLeftDoorOffset : 0;
    panel.group.position.x = panel.side * 1.67 + panel.offset;
  });
  hangerCords.forEach(({ rope, point }) => rope.reset(hangerJunction(), hangerEnd(point), hangerSurface()));
  cameraYaw = 0;
  cameraPitch = 0.18;
  updateCamera();
  elapsed = 0;
  accumulator = 0;
  lastFrame = performance.now();
});

const downward = new THREE.Vector3(0, -1, 0);
const direction = new THREE.Vector3();
const cordEnd = new THREE.Vector3();
const step = 1 / 60;
let lastFrame = performance.now();
let accumulator = 0;
let elapsed = 0;

function frame(now) {
  accumulator = Math.min(accumulator + (now - lastFrame) / 1000, 0.08);
  lastFrame = now;
  while (accumulator >= step) {
    elapsed += step;
    const impacts = physics.step(step, Number(windInput.value) / 100, elapsed);
    const junction = hangerJunction();
    const surface = hangerSurface();
    hangerCords.forEach(({ rope, point }) => rope.step(step, junction, hangerEnd(point), surface));
    for (const impact of impacts) {
      audio.strike(impact.second, impact.intensity, `${impact.first}-${impact.second}`);
    }
    accumulator -= step;
  }

  topGroup.position.set(physics.support.x, TOP_Y + physics.support.y, physics.support.z);
  topGroup.rotation.y = physics.support.yaw;
  ropeShadows.count = 0;
  hangerCords.forEach(({ line, rope }) => {
    updateRopeLine(line, rope);
    for (let index = 0; index < rope.points.length - 1; index++) {
      appendRopeShadow(rope.points[index], rope.points[index + 1]);
    }
  });
  physics.chimes.forEach((chime, index) => {
    direction.set(chime.x, -Math.sqrt(1 - chime.x * chime.x - chime.z * chime.z), chime.z);
    tubeMeshes[index].pivot.position.set(chime.anchor.x, chime.anchor.y, chime.anchor.z);
    tubeMeshes[index].pivot.quaternion.setFromUnitVectors(downward, direction);
    cordEnd.set(
      chime.anchor.x + direction.x * CORD_LENGTH,
      chime.anchor.y + direction.y * CORD_LENGTH,
      chime.anchor.z + direction.z * CORD_LENGTH
    );
    updateCord(tubeMeshes[index].cord, chime.anchor, cordEnd);
    appendRopeShadow(chime.anchor, cordEnd);
  });
  ropeShadows.instanceMatrix.needsUpdate = true;
  animateToneChange(now);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
