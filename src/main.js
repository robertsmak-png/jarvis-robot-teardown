// Robot nad obrazem z kamery, sterowany dłońmi. Gesty (hands/) z apki V8 Volvex AI;
// scena: humanoid z GLB rozbierany „na części pierwsze” w trzech poziomach:
//   1  kończyny odchodzą (rozbiórka łańcuchowa)
//   2  obudowy pękają na pół, widać wnętrze: 29 modułów stawów, ogniwa i płytki w tułowiu, czujniki w głowie
//   3  każdy moduł rozsypuje się wzdłuż osi: pokrywa, enkoder, stojan, wirnik z magnesami,
//      przekładnia planetarna, łożysko krzyżowe, tuleja, kołnierz; ogniwa w siatkę, płytki do przodu
// Dwie pięści od siebie = poziom głębiej, do siebie = poziom wyżej. Szczypnięcie na czymkolwiek = karta.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { attachHands } from './hands.js';
import { createMotionSmoother } from './smooth.js';
import { ROBOT, COMPONENTS, partFor, bodyLabel } from './g1-parts.js';

const BLUE = new THREE.Color('#58c4ff');
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const MAXLV = 3;
const Y = new THREE.Vector3(0, 1, 0);

// ---------- render ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 50);
camera.position.set(0, 0, 4.2);
// studio: miękki klucz z góry, wypełnienie, dwa niebieskie kontry (krawędzie świecą na tle kamery)
const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(2.5, 4, 3.5); scene.add(key);
const fill = new THREE.DirectionalLight(0xdfe8ff, 0.6); fill.position.set(-3, 1, 2.5); scene.add(fill);
const rim = new THREE.DirectionalLight(0x58c4ff, 3.2); rim.position.set(-3, 2, -3); scene.add(rim);
const rim2 = new THREE.DirectionalLight(0x58c4ff, 2.0); rim2.position.set(3, 0.5, -2.5); scene.add(rim2);
scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x0b1220, 0.35));

// poświata (bloom) tylko na tym, co jasno świeci: stawy, podświetlenie, poświata pod stopami
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.45, 1.0);
// poświata dodaje tylko kolor, nie krycie: poza robotem świeci na obraz z kamery, zamiast go zaciemniać
bloom.blendMaterial.blending = THREE.CustomBlending;
bloom.blendMaterial.blendSrc = THREE.OneFactor; bloom.blendMaterial.blendDst = THREE.OneFactor;
bloom.blendMaterial.blendSrcAlpha = THREE.ZeroFactor; bloom.blendMaterial.blendDstAlpha = THREE.OneFactor;
composer.addPass(bloom);
composer.addPass(new OutputPass());
let useBloom = true;
const portrait = () => innerHeight > innerWidth * 1.1;
function resize() {
  document.body.classList.toggle('portrait', portrait());
  renderer.setSize(innerWidth, innerHeight, false);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

const stage = new THREE.Group();
const spin = new THREE.Group();
const robot = new THREE.Group();
stage.add(spin); spin.add(robot); scene.add(stage);
stage.visible = false;
spin.rotation.y = 0.45;
robot.rotation.y = -Math.PI / 2;   // model patrzy w +X (MuJoCo), obróć przodem do kamery

// ---------- rejestr wszystkiego, co da się wskazać ----------
// unit = { kind: 'body'|'comp', body, comp, info, objects:[Object3D], label }
const units = [];
const allMeshes = [];
function addMesh(mesh, unit, glowJoint = false) {
  const obc = mesh.material.onBeforeCompile;
  mesh.material = mesh.material.clone();
  mesh.material.onBeforeCompile = obc;
  mesh.material.emissive = new THREE.Color(0);
  mesh.userData.unit = unit;
  allMeshes.push({ mesh, unit, glowJoint, baseOpacity: mesh.material.opacity ?? 1, baseTransparent: mesh.material.transparent });
}

// ---------- model ----------
const V = (a) => new THREE.Vector3(...a);
const B = {};
let bodies = [];
let meta;

// Rozcięcie bryły płaszczyzną z = cz: trójkąty przecięte dokładnie (krawędź cięcia prosta jak w przekroju).
function splitGeometry(g, cz) {
  const src = g.index ? g.toNonIndexed() : g;
  const P = src.attributes.position.array, N = src.attributes.normal.array;
  const out = [{ p: [], n: [] }, { p: [], n: [] }];   // [z >= cz, z < cz]
  const vert = (i) => ({ p: [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], n: [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]] });
  const lerp = (a, b, t) => ({ p: a.p.map((x, k) => x + (b.p[k] - x) * t), n: a.n.map((x, k) => x + (b.n[k] - x) * t) });
  const emit = (side, poly) => {
    for (let k = 1; k + 1 < poly.length; k++) for (const v of [poly[0], poly[k], poly[k + 1]]) { out[side].p.push(...v.p); out[side].n.push(...v.n); }
  };
  for (let i = 0; i < P.length / 3; i += 3) {
    const tri = [vert(i), vert(i + 1), vert(i + 2)];
    const d = tri.map((v) => v.p[2] - cz);
    if (d.every((x) => x >= 0)) { emit(0, tri); continue; }
    if (d.every((x) => x < 0)) { emit(1, tri); continue; }
    const pos = [], neg = [];
    for (let k = 0; k < 3; k++) {
      const a = tri[k], b = tri[(k + 1) % 3], da = d[k], db = d[(k + 1) % 3];
      (da >= 0 ? pos : neg).push(a);
      if ((da >= 0) !== (db >= 0)) { const x = lerp(a, b, da / (da - db)); pos.push(x); neg.push(x); }
    }
    emit(0, pos); emit(1, neg);
  }
  return out.map(({ p, n }) => {
    const ng = new THREE.BufferGeometry();
    ng.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    ng.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    return ng;
  });
}

// Skorupa: błyszczący plastik, wnętrze (tył ścianek) ciemne - po rozcięciu widać grubość jak w przekroju.
function shellMaterial(src) {
  const c = src.color ? src.color.clone() : new THREE.Color(0xdddddd);
  const light = c.r + c.g + c.b > 1.5;
  const m = new THREE.MeshPhysicalMaterial({
    color: c, metalness: light ? 0.05 : 0.55, roughness: light ? 0.32 : 0.38,
    clearcoat: light ? 0.8 : 0.3, clearcoatRoughness: 0.18, envMapIntensity: 1.15, side: THREE.DoubleSide,
  });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n  if (!gl_FrontFacing) diffuseColor.rgb = vec3(0.035, 0.05, 0.08);');
  };
  return m;
}

async function loadRobot() {
  meta = await (await fetch(ROBOT.meta)).json();
  const gltf = await new GLTFLoader().loadAsync(ROBOT.model);
  gltf.scene.updateMatrixWorld(true);
  const meshesByBody = {};
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    let n = o; while (n && !meta.bodies[n.name]) n = n.parent;
    (meshesByBody[n ? n.name : o.name] ||= []).push(o);
  });
  bodies = Object.keys(meta.bodies);
  const P = {};
  for (const b of bodies) P[b] = V(meta.bodies[b].joint ? meta.bodies[b].joint.pos : meta.bodies[b].center);
  for (const b of bodies) {
    const m = meta.bodies[b];
    const pivot = new THREE.Group(); pivot.name = b;
    const base = P[b].clone().sub(m.parent ? P[m.parent] : new THREE.Vector3());
    pivot.position.copy(base);
    const cLocal = V(m.center).sub(P[b]);
    const finger = b.includes('_hand_') && !b.includes('palm');
    const info = partFor(b);
    const unit = { kind: 'body', body: b, info, objects: [], label: info.key === 'joint' ? bodyLabel(b) : info.name };
    units.push(unit);
    const halves = [];
    const box = new THREE.Box3();
    for (const src of meshesByBody[b] || []) {
      const g = src.geometry.clone().applyMatrix4(src.matrixWorld);
      g.translate(-P[b].x, -P[b].y, -P[b].z);
      g.computeVertexNormals();
      g.computeBoundingBox(); box.union(g.boundingBox);
      const mat = shellMaterial(src.material);
      // obudowa na dwie połowy lewo-prawo (oś Z modelu), palce w całości
      const parts = finger ? [g] : splitGeometry(g, cLocal.z);
      parts.forEach((pg, i) => {
        const mesh = new THREE.Mesh(pg, mat);
        mesh.userData.half = finger ? 0 : (i === 0 ? 1 : -1);
        pivot.add(mesh); halves.push(mesh); unit.objects.push(mesh);
        addMesh(mesh, unit, !!m.joint && !finger);
      });
    }
    const pc = m.parent ? V(meta.bodies[m.parent].center) : V(m.center);
    const dir = V(m.center).sub(pc);
    if (dir.length() < 0.02) dir.set(0, 0.05, 0);
    const off = dir.multiplyScalar(finger ? 0.6 : b === 'head_link' ? 1.3 : 0.55);
    if (b.startsWith('torso')) off.y += 0.07;
    if (b === 'waist_yaw_link') off.y += 0.03;
    const j = m.joint ? { axis: V(m.joint.axis).normalize(), range: m.joint.range, name: m.joint.name } : null;
    B[b] = { pivot, halves, base, off, joint: j, cLocal, size: box.getSize(new THREE.Vector3()), parent: m.parent, unit, internals: [] };
  }
  for (const b of bodies) (B[b].parent ? B[B[b].parent].pivot : robot).add(B[b].pivot);
  robot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(robot);
  robot.position.sub(box.getCenter(new THREE.Vector3()));
  floor = floorGlow(box.min.y - box.getCenter(new THREE.Vector3()).y + 0.005);
  $('credit').textContent = ROBOT.credit + ' | inner parts: illustrative shapes | hands: Volvex AI (personal use)';
}

// ---------- części wewnętrzne ----------
// GLB z tools/blender/teardown_parts (skala rzeczywista, oś obrotowa = Y), zlane do 1 siatki na materiał.
const PART_GLB = ['lidar', 'camera', 'compute', 'chip', 'memory', 'ic', 'battery', 'magnet', 'gear', 'bearing', 'bushing', 'cable'];
const LIB = {};
async function loadParts() {
  const loader = new GLTFLoader();
  await Promise.all(PART_GLB.map(async (n) => {
    const g = await loader.loadAsync(`models/parts/${n}.glb`);
    g.scene.updateMatrixWorld(true);
    const byMat = new Map();
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      let geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
      for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
      if (!geo.attributes.normal) geo.computeVertexNormals();
      geo = geo.index ? geo.toNonIndexed() : geo;
      geo.morphAttributes = {};
      const key = o.material.name || o.material.uuid;
      if (!byMat.has(key)) byMat.set(key, { mat: o.material, geos: [] });
      byMat.get(key).geos.push(geo);
    });
    const grp = new THREE.Group();
    for (const { mat, geos } of byMat.values()) {
      const m = mat.clone();
      m.envMapIntensity = 1.2;
      grp.add(new THREE.Mesh(mergeGeometries(geos), m));
    }
    LIB[n] = grp;
  }));
}
const libClone = (n) => {
  const g = new THREE.Group();
  LIB[n].children.forEach((m) => g.add(new THREE.Mesh(m.geometry, m.material)));
  return g;
};

// proste bryły modułu stawu (wymiary dla modułu o promieniu bazowym 31 mm, oś = Y)
const MM = 0.001;
const MAT = {
  alu: new THREE.MeshStandardMaterial({ color: 0xb9bcc2, metalness: 0.85, roughness: 0.32 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x1b1d22, metalness: 0.5, roughness: 0.45 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x8a8d93, metalness: 0.9, roughness: 0.3 }),
  copper: new THREE.MeshStandardMaterial({ color: 0xc46a32, metalness: 0.9, roughness: 0.35 }),
  packcase: new THREE.MeshStandardMaterial({ color: 0x2a2f38, metalness: 0.3, roughness: 0.5, transparent: true, opacity: 0.55 }),
};
function tube(rIn, rOut, h, mat, seg = 64) {
  const shape = new THREE.Shape(); shape.absarc(0, 0, rOut, 0, Math.PI * 2, false);
  const hole = new THREE.Path(); hole.absarc(0, 0, rIn, 0, Math.PI * 2, true); shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: seg });
  g.translate(0, 0, -h / 2); g.rotateX(-Math.PI / 2);
  return new THREE.Mesh(g, mat);
}
const disc = (r, h, mat, seg = 64) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);
function stator() {
  const g = new THREE.Group();
  g.add(tube(4 * MM, 9 * MM, 14 * MM, MAT.steel));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    for (const [w, h, d, m] of [[4.5, 14, 3, MAT.steel], [3.5, 11, 4.6, MAT.copper]]) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(w * MM, h * MM, d * MM), m);
      t.position.set(Math.cos(a) * 11 * MM, 0, Math.sin(a) * 11 * MM); t.rotation.y = -a; g.add(t);
    }
  }
  return g;
}
function flange() {
  const g = new THREE.Group();
  g.add(tube(6 * MM, 26 * MM, 5 * MM, MAT.alu));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const bolt = disc(1.6 * MM, 6 * MM, MAT.dark, 16);
    bolt.position.set(Math.cos(a) * 20 * MM, 0, Math.sin(a) * 20 * MM); g.add(bolt);
  }
  return g;
}
function cover() {
  const g = new THREE.Group();
  g.add(disc(33 * MM, 5 * MM, MAT.alu));
  const ring = tube(30 * MM, 33 * MM, 9 * MM, MAT.alu); ring.position.y = 4 * MM; g.add(ring);
  return g;
}

// Kawałek wnętrza: obiekt w pivocie ciała, pozycja złożona p0, rozłożona p1 (poziom 3), obrót q.
function inner(body, obj, p0, p1, q, comp, label, spinAxis = false) {
  obj.position.copy(p0);
  if (q) obj.quaternion.copy(q);
  B[body].pivot.add(obj);
  B[body].internals.push({ obj, p0: p0.clone(), p1: p1.clone(), spinAxis, ord: B[body].internals.length });
  const unit = { kind: 'comp', comp, body, info: COMPONENTS[comp], objects: [obj], label };
  units.push(unit);
  obj.traverse((m) => { if (m.isMesh) addMesh(m, unit); });
}

function actuatorRadius(name) {
  if (/knee/.test(name)) return 0.042;
  if (/hip/.test(name)) return 0.040;
  if (/waist|torso/.test(name)) return 0.034;
  if (/ankle/.test(name)) return 0.026;
  if (/shoulder/.test(name)) return 0.030;
  if (/elbow/.test(name)) return 0.028;
  if (/wrist/.test(name)) return 0.020;
  return 0;
}

function buildInternals() {
  let count = 0;
  for (const b of bodies) {
    const e = B[b];
    if (!e.joint || b.includes('_hand_')) continue;
    const R = actuatorRadius(b);
    if (!R) continue;
    count++;
    const s = R / (31 * MM);
    const ax = e.joint.axis.clone();
    const q = new THREE.Quaternion().setFromUnitVectors(Y, ax);
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const at = (mm) => ax.clone().multiplyScalar(mm * MM * s);
    const add = (obj, comp, z0, z1, sideMM = 0) => {
      obj.scale.setScalar(s);
      inner(b, obj, at(z0), at(z1).add(side.clone().multiplyScalar(sideMM * MM * s)), q, comp,
        `${COMPONENTS[comp].name} / ${bodyLabel(b)}`, comp === 'rotor' || comp === 'gearbox');
    };
    // złożony: wszystko w obudowie (-24..+24 mm); rozłożony: rozsypany wzdłuż osi stawu
    add(cover(), 'cover', -24, -165);
    add(libClone('ic'), 'encoder', -18, -128);
    add(stator(), 'stator', -6, -88);
    add(libClone('magnet'), 'rotor', -6, -46);
    add(libClone('gear'), 'gearbox', 9, 6);
    add(libClone('bearing'), 'bearing', 18, 52);
    add(libClone('bushing'), 'bushing', 18, 92);
    add(flange(), 'flange', 23, 125);
    add(tube(31 * MM, 34 * MM, 44 * MM, MAT.alu), 'housing', 0, 0, 120);
  }

  const T = 'torso_link';
  if (B[T]) {
    const c = B[T].cLocal;
    const packC = c.clone().add(new THREE.Vector3(-0.035, -0.045, 0));
    inner(T, new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.085, 0.13), MAT.packcase), packC,
      packC.clone().add(new THREE.Vector3(-0.25, 0, 0)), null, 'packcase', 'BATTERY PACK');
    for (let i = 0; i < 5; i++) for (let k = 0; k < 3; k++) {   // poglądowo: 15 ogniw
      const p0 = packC.clone().add(new THREE.Vector3((k - 1) * 0.019, 0, (i - 2) * 0.023));
      const p1 = packC.clone().add(new THREE.Vector3(-0.12 + (k - 1) * 0.05, 0.02 + (k - 1) * 0.03, (i - 2) * 0.055));
      inner(T, libClone('battery'), p0, p1, null, 'cell', 'BATTERY CELL');
    }
    const face = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2); // płytka twarzą do przodu (+X)
    const cC = c.clone().add(new THREE.Vector3(0.03, 0.055, 0));
    const big = (n, k) => { const g = libClone(n); g.scale.setScalar(k); return g; };
    inner(T, big('compute', 1.3), cC, cC.clone().add(new THREE.Vector3(0.28, 0.06, 0)), face, 'compute', 'JETSON ORIN MODULE');
    inner(T, big('chip', 1.4), cC.clone().add(new THREE.Vector3(0.008, -0.04, 0.03)), cC.clone().add(new THREE.Vector3(0.3, -0.06, 0.11)), face, 'chip', 'RK3588');
    inner(T, big('memory', 1.3), cC.clone().add(new THREE.Vector3(0.008, -0.04, -0.03)), cC.clone().add(new THREE.Vector3(0.3, -0.06, -0.11)), face, 'memory', 'RAM + STORAGE');
    for (const zz of [-0.05, 0.05]) {
      const p0 = c.clone().add(new THREE.Vector3(0, -0.01, zz));
      inner(T, libClone('cable'), p0, p0.clone().add(new THREE.Vector3(0.12, -0.14, zz * 2.2)),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2), 'cable', 'CABLE HARNESS');
    }
  }
  const H = 'head_link';
  if (B[H]) {
    const c = B[H].cLocal;
    inner(H, libClone('lidar'), c.clone().add(new THREE.Vector3(0, 0.025, 0)), c.clone().add(new THREE.Vector3(0, 0.13, 0)), null, 'lidar', 'LIVOX MID-360');
    inner(H, libClone('camera'), c.clone().add(new THREE.Vector3(0.04, -0.03, 0)), c.clone().add(new THREE.Vector3(0.24, -0.06, 0)),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2), 'camera', 'REALSENSE D435i');
  }
  return count;
}

// ---------- stan ----------
const st = {
  empty: true, appear: 0, appearing: false,
  lv: 0, lvTo: 0,
  running: false, runK: 0, gas: 0, gasTo: 0, phase: 0, flash: -1,
  part: null,
};
const look = { xray: false };
function setLevel(to) {
  if (st.part) return;
  to = clamp(Math.round(to), 0, MAXLV);
  if (to > 0) st.running = false;
  st.lvTo = to;
}

// ---------- ruch ----------
function pose(t, amp) {
  const s = Math.sin, PI = Math.PI;
  const q = {};
  for (const side of ['left', 'right']) {
    const ph = side === 'left' ? 0 : PI;
    q[`${side}_hip_pitch_joint`] = -0.42 * amp * Math.max(0, s(t + ph));
    q[`${side}_knee_joint`] = 0.8 * amp * Math.max(0, s(t + ph));
    q[`${side}_ankle_pitch_joint`] = -0.38 * amp * Math.max(0, s(t + ph));
    q[`${side}_shoulder_pitch_joint`] = 0.45 * amp * s(t + ph + PI);
    q[`${side}_elbow_joint`] = (0.5 + 0.25 * s(t + ph)) * amp;
    q[`${side}_shoulder_roll_joint`] = (side === 'left' ? 0.12 : -0.12) * amp;
  }
  q.waist_yaw_joint = 0.18 * amp * s(t);
  for (const b of bodies) {
    const j = B[b].joint;
    if (j && b.includes('_hand_')) q[j.name] = 0.5 * amp * (0.5 + 0.5 * s(t * 2));
  }
  return q;
}
function applyPose() {
  if (st.runK < 1e-3 && st.phase === 0) return;
  const q = pose(st.phase, st.runK);
  for (const b of bodies) {
    const { joint, pivot } = B[b];
    if (!joint) continue;
    let a = q[joint.name] || 0;
    if (joint.range) a = clamp(a, joint.range[0], joint.range[1]);
    pivot.quaternion.setFromAxisAngle(joint.axis, a);
  }
}

// ---------- wygląd ----------
const depthCache = {};
function chainDepth(b) {
  if (depthCache[b] !== undefined) return depthCache[b];
  let d = 0, p = B[b].parent; while (p) { d++; p = B[p].parent; }
  return (depthCache[b] = d);
}
const hoverUnits = new Set();
function paint(now) {
  const tFlash = st.flash >= 0 ? (now - st.flash) / 1000 : 99;
  const hide = st.part ? st.part.hide : null;
  const insideOn = st.lv > 0.98;
  const shellGhost = ease(st.lv - 2);
  for (const r of allMeshes) {
    const { mesh, unit } = r;
    let glow = 0;
    if (r.glowJoint && tFlash < 3) glow = Math.max(0, 1 - Math.abs(tFlash * 6 - chainDepth(unit.body)) / 1.5);
    if (st.running && r.glowJoint) glow = Math.max(glow, 0.12 + 0.1 * st.gas);
    if (hoverUnits.has(unit)) glow = Math.max(glow, 0.9);
    mesh.material.emissive.copy(BLUE).multiplyScalar(glow * (hoverUnits.has(unit) ? 2.2 : r.glowJoint ? 0.9 : 1.6));
    let op = r.baseOpacity;
    if (hide) op = hide.has(unit) ? 0 : 0.1;
    else if (unit.kind === 'body' && (look.xray || shellGhost > 0.01)) op = look.xray ? 0.3 : 1 - 0.75 * shellGhost;
    const tr = op < 0.999 || r.baseTransparent;
    if (mesh.material.transparent !== tr) { mesh.material.transparent = tr; mesh.material.needsUpdate = true; }
    mesh.material.opacity = op;
    mesh.material.depthWrite = op > 0.95;
    mesh.visible = op > 0.01 && (unit.kind === 'body' || insideOn);
  }
}

// ---------- układ według poziomu ----------
const _o = new THREE.Vector3();
const LEVEL_NAMES = ['', 'LEVEL 1 / LIMBS', 'LEVEL 2 / SHELLS OFF', 'LEVEL 3 / EVERY PART'];
// Fala: każdy kawałek rusza z opóźnieniem d (0..1) i dojeżdża z lekkim odbiciem.
const backOut = (t) => { t = clamp(t, 0, 1); const c1 = 1.2, c3 = c1 + 1; return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2; };
const SPAN = 0.5;
const wave = (L, d) => backOut((clamp(st.lv - (L - 1), 0, 1) - d * (1 - SPAN)) / SPAN);
let maxDepth = 1;
function layout(dt) {
  const d = st.lvTo - st.lv;
  const dur = Math.max(st.lv, st.lvTo) > 2 ? 2.2 : 1.6;
  if (Math.abs(d) > 1e-4) st.lv += Math.sign(d) * Math.min(Math.abs(d), dt / dur);
  for (const b of bodies) {
    const E = B[b];
    const dep = chainDepth(b) / maxDepth;
    const e1 = wave(1, 1 - dep);                 // poziom 1: najpierw dłonie i stopy, na końcu tułów
    const e2 = wave(2, dep);                     // poziom 2: skorupy pękają od tułowia na zewnątrz
    const e3 = ease(st.lv - 2);
    const spread = e1 + 0.9 * e3;   // na poziomie 3 kończyny rozjeżdżają się dalej, robi się miejsce
    _o.copy(E.off).multiplyScalar(spread);
    _o.y *= 1 - 0.35 * e3; _o.z *= 1 + 1.3 * e3;   // poziom 3: mniej w pionie, więcej na boki
    E.pivot.position.copy(E.base).add(_o);
    const w = Math.max(0.05, E.size.z) * 0.75 * e2 + (b === 'torso_link' ? 0.08 * e2 : 0) + 0.05 * e3;
    for (const h of E.halves) h.position.set(0, 0, h.userData.half * w);
    const n = E.internals.length;
    for (const r of E.internals) {
      const k = wave(3, 0.65 * (r.ord / Math.max(1, n - 1)) + 0.35 * dep);   // pokrywa pierwsza, obudowa ostatnia
      r.obj.position.lerpVectors(r.p0, r.p1, k);
      if (r.spinAxis && k > 0.5) r.obj.rotateOnAxis(Y, dt * 0.8);   // wirniki i przekładnie kręcą się po rozłożeniu
    }
  }
  showFacts(st.lv > 0.6 && !st.part && !(portrait() && (st.lv > 2.5 || st.lvTo >= 3)));   // w pionie na poz. 3 miejsce dla podpisów
  $('level').textContent = st.lvTo > 0 ? LEVEL_NAMES[st.lvTo] : '';
}

// ---------- podpisy z liniami (poziom 3) ----------
// Drukowane wielkie litery na kresce-półce, linia do części, kropka na części. Kolumny po bokach robota.
const LABEL_PICK = [
  ['rotor', 'left_knee_link'], ['stator', 'left_knee_link'], ['gearbox', 'left_knee_link'], ['bearing', 'left_knee_link'],
  ['encoder', 'right_knee_link'], ['bushing', 'right_hip_pitch_link'],
  ['cell', 'torso_link'], ['compute', 'torso_link'], ['chip', 'torso_link'], ['lidar', 'head_link'], ['camera', 'head_link'],
];
const brand = (s) => s.word || s.logo.replace(/\.(svg|png)$/, '').toUpperCase();
const labels = [];
const svgNS = 'http://www.w3.org/2000/svg';
function buildLabels() {
  const svg = $('leaders');
  for (const [comp, body] of LABEL_PICK) {
    const u = units.find((x) => x.kind === 'comp' && x.comp === comp && x.body === body);
    if (!u) continue;
    const info = COMPONENTS[comp];
    const el = document.createElement('div');
    el.className = 'tag';
    const who = [...new Set(info.sup.map(brand))].slice(0, 2).join(' / ');
    el.innerHTML = `<b>${info.name}</b><span>${who}</span>`;
    $('tags').appendChild(el);
    const line = document.createElementNS(svgNS, 'polyline');
    const dot = document.createElementNS(svgNS, 'circle'); dot.setAttribute('r', 3.2);
    svg.append(line, dot);
    labels.push({ u, el, line, dot, y: null, w: 0 });
  }
}
const _v = new THREE.Vector3();
function updateLabels() {
  const a = clamp((st.lv - 2.55) / 0.45, 0, 1) * (st.part ? 0 : 1) * (st.empty ? 0 : 1);
  $('tags').style.opacity = a; $('leaders').style.opacity = a;
  if (a <= 0) return;
  const W = innerWidth, H = innerHeight;
  stage.getWorldPosition(_v).project(camera);
  const cx = (_v.x * 0.5 + 0.5) * W;
  const PORTRAIT_SKIP = new Set(['bushing', 'encoder', 'stator']);
  for (const L of labels) L.el.style.display = L.line.style.display = L.dot.style.display = portrait() && PORTRAIT_SKIP.has(L.u.comp) ? 'none' : '';
  const pts = labels.filter((L) => !(portrait() && PORTRAIT_SKIP.has(L.u.comp))).map((L) => {
    L.u.objects[0].getWorldPosition(_v).project(camera);
    return { L, x: (_v.x * 0.5 + 0.5) * W, y: (-_v.y * 0.5 + 0.5) * H };
  });
  for (const side of [-1, 1]) {
    const list = pts.filter((p) => (p.x < cx ? -1 : 1) === side).sort((a, b) => a.y - b.y);
    const colX = portrait() ? (side < 0 ? 10 : W - 10) : clamp(cx + side * W * 0.25, W * 0.03, W * 0.97);
    const GAP = portrait() ? 40 : 48, top = H * (portrait() ? 0.12 : 0.12), bot = H * (portrait() ? 0.84 : 0.8);
    const ys = [];
    list.forEach((p, i) => { ys[i] = Math.max(clamp(p.y, top, bot), i ? ys[i - 1] + GAP : top); });
    for (let i = list.length - 1; i >= 0; i--) ys[i] = Math.min(ys[i], i === list.length - 1 ? bot : ys[i + 1] - GAP);
    list.forEach((p, i) => {
      const ty = ys[i];
      const L = p.L;
      L.y = L.y === null ? ty : L.y + (ty - L.y) * 0.25;
      if (!L.w) L.w = L.el.offsetWidth;
      L.w = L.el.offsetWidth;
      const x0 = clamp(side < 0 ? colX - L.w : colX, 6, W - L.w - 6);   // lewa krawędź podpisu, w ekranie
      const inner = side < 0 ? x0 + L.w : x0;             // koniec półki od strony robota
      const outer = side < 0 ? x0 : x0 + L.w;
      L.el.style.transform = `translate(${x0}px, ${L.y - 34}px)`;
      L.el.style.textAlign = side < 0 ? 'right' : 'left';
      L.line.setAttribute('points', `${p.x},${p.y} ${inner},${L.y} ${outer},${L.y}`);
      L.dot.setAttribute('cx', p.x); L.dot.setAttribute('cy', p.y);
    });
  }
}

// ---------- poświata pod stopami ----------
function floorGlow(y) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(88,196,255,0.55)'); gr.addColorStop(0.35, 'rgba(88,196,255,0.18)'); gr.addColorStop(1, 'rgba(88,196,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = -1;
  spin.add(m);
  return m;
}
let floor = null;

// ---------- wybór ----------
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function unitAt(x, y) {
  if (!stage.visible) return null;
  ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObject(robot, true).find((h) => h.object.visible && h.object.material.opacity > 0.05 && h.object.userData.unit);
  return hit ? groupOf(hit.object.userData.unit) : null;
}
// dłoń = cała dłoń z palcami
function groupOf(u) {
  if (u && u.kind === 'body' && u.info.key === 'hand') {
    const side = u.body.startsWith('left') ? 'left' : 'right';
    const members = units.filter((x) => x.kind === 'body' && x.body.startsWith(side + '_hand_'));
    return { ...u, body: side + '_hand_palm_link', objects: members.flatMap((x) => x.objects), members, label: 'HAND' };
  }
  return u;
}
const hoverBy = { R: { u: null, t: -1e9 }, L: { u: null, t: -1e9 } };

function pickUnit(u) {
  if (!u || st.part || st.lv < 0.5 || Math.abs(st.lv - st.lvTo) > 0.05) return false;
  const holder = new THREE.Group(); scene.add(holder);
  const innerG = new THREE.Group(); holder.add(innerG);
  for (const o of u.objects) {
    o.updateWorldMatrix(true, true);
    o.traverse((m) => {
      if (!m.isMesh) return;
      const c = new THREE.Mesh(m.geometry, m.material.clone());
      c.material.transparent = false; c.material.opacity = 1; c.material.depthWrite = true;
      c.material.emissive = new THREE.Color(0);
      c.applyMatrix4(m.matrixWorld);
      innerG.add(c);
    });
  }
  const box = new THREE.Box3().setFromObject(innerG);
  const center = box.getCenter(new THREE.Vector3());
  innerG.children.forEach((c) => c.position.sub(center));
  holder.position.copy(center);
  st.part = { hide: new Set(u.members || [u]), holder, inner: innerG, from: center.clone(), size: box.getSize(new THREE.Vector3()).length(), t: 0, back: false, k: 1 };
  showCard(u);
  return true;
}
function putBack() { if (st.part && !st.part.back) { st.part.back = true; st.part.t = 0; hideCard(); } }
function partTarget() {
  const d = 2.4;
  const h = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const p = portrait()
    ? new THREE.Vector3(0, h * 0.16, -d).applyMatrix4(camera.matrixWorld)
    : new THREE.Vector3(-h * camera.aspect * 0.18, 0, -d).applyMatrix4(camera.matrixWorld);
  const room = portrait() ? Math.min(h * 0.22, h * camera.aspect * 0.6) : h * 0.45;
  return { p, scale: room / Math.max(0.01, st.part.size) };
}

function showCard(u) {
  const i = u.info;
  const rows = i.sup.map((s) => `<div class="sup">
      ${s.logo ? `<div class="logo${s.dark ? ' dark' : ''}"><img src="img/logos/${s.logo}" onerror="this.parentNode.className='logo word';this.parentNode.textContent='${s.logo.split('.')[0].toUpperCase()}'"></div>` : `<div class="logo word">${s.word}</div>`}
      <div><div class="m">${s.model}</div><div class="w">${s.what}</div></div>
      <div class="src ${s.src}">${s.src}</div></div>`).join('');
  const sub = u.kind === 'comp' ? 'INSIDE ' + bodyLabel(u.body) : (i.name.startsWith(bodyLabel(u.body)) ? '&nbsp;' : bodyLabel(u.body));
  $('card').innerHTML = `<div class="kicker">WHO BUILDS THE ROBOTS? / ${ROBOT.name}</div>
    <h2>${i.name}</h2><div class="body">${sub}</div>
    <img class="part" src="img/parts/${i.img}.png" onerror="this.remove()">
    ${rows}<div class="lines">${i.lines.join('<br>')}</div>
    ${u.kind === 'comp' ? '<div class="illu">SHAPE ILLUSTRATIVE. SUPPLIERS FROM SOURCES.</div>' : ''}`;
  $('card').classList.add('on');
}
function hideCard() { $('card').classList.remove('on'); }
function showFacts(on) {
  if (on && !$('facts').innerHTML) {
    $('facts').innerHTML = `<div class="t">${ROBOT.name}, EXPLODED</div><div class="row">${ROBOT.facts
      .map(([n, c]) => `<div><b>${n}</b><span>${c}</span></div>`).join('')}</div><div class="s">${ROBOT.source}</div>`;
  }
  $('facts').classList.toggle('on', on);
}

// ---------- API dla gestów ----------
const api = {};
const smoother = createMotionSmoother();
api.gestureMode = () => {
  if (st.appearing) return 'busy';
  if (st.empty) return 'empty';
  if (st.part) return st.part.back ? 'busy' : 'part';
  if (Math.abs(st.lv - st.lvTo) > 0.05) return 'busy';
  if (st.lvTo >= 1) return 'pick';
  if (st.running) return 'running';
  return 'engine';
};
api.handsOnCpu = () => false;
api.gestureFlags = () => ({ dustEnding: false });
api.summon = (x0, y0, x1, y1) => {
  if (!st.empty) return;
  if (x0 !== undefined) {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const h = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    stage.position.set(((cx / innerWidth) - 0.5) * h * camera.aspect, -((cy / innerHeight) - 0.5) * h, 0);
    stage.userData.scale = clamp(Math.abs(y1 - y0) / innerHeight / 0.75, 0.4, 1.6);
  }
  st.empty = false; st.appearing = true; st.appear = 0;
};
let pointerTick = 0;
api.handPointers = (list) => {
  if (++pointerTick % 2) return;   // co druga klatka kamery: raycast po ~1000 siatkach
  const now = performance.now();
  hoverUnits.clear();
  if (api.gestureMode() !== 'pick') { hideLabel(); return; }
  let any = false;
  for (const p of list) {
    if (p.pinching) continue;
    const u = unitAt(p.x, p.y);
    if (u) { hoverBy[p.hand] = { u, t: now }; (u.members || [u]).forEach((x) => hoverUnits.add(x)); showLabel(p.x, p.y, u); any = true; }
  }
  if (!any) hideLabel();
};
api.handHover = () => {
  const now = performance.now();
  const what = (h) => (api.gestureMode() === 'pick' && now - hoverBy[h].t < 400 ? 'part' : '');
  return { R: what('R'), L: what('L') };
};
api.handPick = (hand, x, y) => {
  const h = hoverBy[hand];
  const u = h && performance.now() - h.t < 700 ? h.u : unitAt(x, y);
  return u ? pickUnit(u) : false;
};
api.putBack = putBack;
api.handOrbit = (dx, dy) => smoother.pushOrbit(dx, dy);
api.handScale = (k, dx, dy) => smoother.pushScale(Math.log(Math.max(k, 1e-4)), dx / innerWidth, dy / innerHeight);
api.handDrag = () => {};
api.handPull = (dir) => setLevel(st.lvTo + (dir === 'apart' ? 1 : -1));
api.handSnap = () => start();
api.handGas = (on) => { st.gasTo = on && st.running ? 1 : 0; };
api.handEnding = () => {};
api.handGather = () => {};
function start() {
  if (st.empty || st.part || st.lv > 0.02) return;
  st.running = true; st.flash = performance.now();
}
function stop() { st.running = false; st.gasTo = 0; }

const label = $('label');
function showLabel(x, y, u) {
  label.textContent = u.label;
  label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -160%)`;
  label.classList.add('on');
}
function hideLabel() { label.classList.remove('on'); }

// ---------- klawisze i mysz ----------
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey) return;
  const k = e.key;
  if (k === 'a' || k === 'A') { if (st.empty) api.summon(); else { st.empty = true; stage.visible = false; putBack(); st.lvTo = st.lv = 0; stop(); } }
  else if (k === ']') setLevel(st.lvTo + 1);
  else if (k === '[') { putBack(); setLevel(st.lvTo - 1); }
  else if (k >= '0' && k <= '3') setLevel(+k);
  else if (k === 's' || k === 'S') start();
  else if (k === 'Enter') (st.running ? stop() : start());
  else if (k === ' ') { st.gasTo = st.running ? 1 : 0; e.preventDefault(); }
  else if (k === 'Escape') putBack();
  else if (k === 'm' || k === 'M') look.xray = !look.xray;
  else if (k === 'l' || k === 'L') useBloom = !useBloom;
  else if (k === 'o' || k === 'O') document.body.classList.toggle('cover');   // czysty kadr do okładki: sam robot
  else if (k === 'b' || k === 'B') document.body.classList.toggle('black');
  else if (k === 'i' || k === 'I') document.body.classList.toggle('clean');
  else if (k === 'ArrowLeft') spin.rotation.y -= 0.2;
  else if (k === 'ArrowRight') spin.rotation.y += 0.2;
  else if (k === 'p' || k === 'P') savePng();
});
addEventListener('keyup', (e) => { if (e.key === ' ') st.gasTo = 0; });
let drag = null, mouseActive = -1e9;
$('c').addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: false, shift: e.shiftKey }; });
addEventListener('pointermove', (e) => {
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    drag.x = e.clientX; drag.y = e.clientY;
    if (drag.shift) smoother.pushScale(0, dx / innerWidth, dy / innerHeight);
    else smoother.pushOrbit(dx * 0.008, dy * 0.008);
    mouseActive = performance.now();
  } else if (api.gestureMode() === 'pick') {
    const u = unitAt(e.clientX, e.clientY);
    hoverUnits.clear();
    if (u) { (u.members || [u]).forEach((x) => hoverUnits.add(x)); showLabel(e.clientX, e.clientY, u); } else hideLabel();
  }
});
addEventListener('pointerup', (e) => {
  if (drag && !drag.moved && api.gestureMode() === 'pick') { const u = unitAt(e.clientX, e.clientY); if (u) pickUnit(u); }
  else if (drag && !drag.moved && api.gestureMode() === 'part') putBack();
  drag = null;
});
addEventListener('wheel', (e) => { smoother.pushScale(-e.deltaY * 0.0015, 0, 0); mouseActive = performance.now(); }, { passive: true });
function savePng() {
  const a = document.createElement('a');
  a.download = `robot-${Date.now()}.png`;
  a.href = renderer.domElement.toDataURL('image/png');
  a.click();
}

// ---------- pętla ----------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (st.appearing) {
    st.appear = Math.min(1, st.appear + dt / 0.9);
    stage.visible = true;
    if (st.appear >= 1) { st.appearing = false; st.flash = now; }
  }
  const shrink = ease(st.lv) * 0.2 + ease(st.lv - 2) * 0.08;
  stage.scale.setScalar((stage.userData.scale || 1) * (st.appearing ? ease(st.appear) : 1) * (stage.userData.zoom || 1) * (1 - shrink) * (portrait() ? 0.86 : 1));
  spin.position.y = portrait() ? -0.1 : 0;

  const hm = api.getHandMotion ? api.getHandMotion() : { orbit: false, scale: false };
  const mouseOn = now - mouseActive < 120;
  const sm = smoother.step(dt, hm.orbit || mouseOn, hm.scale || mouseOn);
  if (st.part && !st.part.back) {
    st.part.inner.rotation.y += sm.orbitX; st.part.inner.rotation.x += sm.orbitY;
    st.part.k = clamp(st.part.k * Math.exp(sm.logK), 0.4, 3);
  } else {
    spin.rotation.y += sm.orbitX;
    spin.rotation.x = clamp(spin.rotation.x + sm.orbitY, -0.6, 0.6);
    stage.userData.zoom = clamp((stage.userData.zoom || 1) * Math.exp(sm.logK), 0.3, 6);
    const h = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    stage.position.x += sm.moveX * h * camera.aspect;
    stage.position.y -= sm.moveY * h;
  }

  layout(dt);

  st.runK += ((st.running ? 1 : 0) - st.runK) * Math.min(1, dt * 3);
  st.gas += (st.gasTo - st.gas) * Math.min(1, dt * 4);
  if (st.running || st.runK > 1e-3) st.phase += dt * (5 + 7 * st.gas);
  else if (st.phase !== 0) { st.phase = 0; for (const b of bodies) if (B[b].joint) B[b].pivot.quaternion.identity(); }
  applyPose();

  const P = st.part;
  if (P) {
    P.t = Math.min(1, P.t + dt / 0.7);
    const k = ease(P.t), tgt = partTarget();
    if (!P.back) {
      P.holder.position.lerpVectors(P.from, tgt.p, k);
      P.holder.scale.setScalar(THREE.MathUtils.lerp(1, tgt.scale * P.k, k));
      P.inner.rotation.y += dt * 0.35;
    } else {
      P.holder.position.lerpVectors(tgt.p, P.from, k);
      P.holder.scale.setScalar(THREE.MathUtils.lerp(tgt.scale * P.k, 1, k));
      if (P.t >= 1) { scene.remove(P.holder); st.part = null; }
    }
  }
  paint(now);
  if (floor) floor.material.opacity = (1 - 0.8 * clamp(st.lv, 0, 1)) * (0.75 + 0.25 * Math.sin(now / 600)) * (st.running ? 1.3 : 1);
  updateLabels();
  api.tickHandOverlay?.(now);
  if (useBloom) composer.render(); else renderer.render(scene, camera);
  status();
}

function help() {
  $('help').innerHTML = [
    '<b>A</b> / two L-frames: robot appears',
    '<b>pinch + drag</b>: turn &nbsp; <b>two pinches</b>: move, size',
    '<b>two fists apart</b> / <b>]</b>: one level deeper (1 limbs, 2 shells, 3 every part)',
    '<b>two fists together</b> / <b>[</b>: one level back',
    '<b>pinch anything</b> / click: pull it out &nbsp; <b>one fist</b> / Esc: back',
    '<b>snap</b> / S / Enter: start &nbsp; <b>left pinch</b> / Space: faster',
    '<b>O</b> clean frame &nbsp; <b>M</b> x-ray &nbsp; <b>L</b> glow &nbsp; <b>B</b> black &nbsp; <b>I</b> clean &nbsp; <b>X</b> record &nbsp; <b>P</b> PNG',
  ].join('<br>');
}
let lastStatus = 0;
function status() {
  const now = performance.now();
  if (now - lastStatus < 250) return; lastStatus = now;
  const h = api.getHands ? api.getHands() : {};
  $('status').textContent = `${api.gestureMode()} | lv ${st.lv.toFixed(2)} | hands: ${h.status || (h.hands ? 'tracking' : 'off')}`;
}

help();
await Promise.all([loadRobot(), loadParts()]);
const nAct = buildInternals();
maxDepth = Math.max(1, ...bodies.map(chainDepth));
buildLabels();
console.log('actuators', nAct, 'meshes', allMeshes.length, 'units', units.length);
window.robotCheck = {
  pickBody: (b) => pickUnit(groupOf(units.find((u) => u.kind === 'body' && u.body === b))),
  pickComp: (c, b) => pickUnit(units.find((u) => u.kind === 'comp' && u.comp === c && (!b || u.body === b))),
  put: putBack, level: setLevel, mode: () => api.gestureMode(),
};
requestAnimationFrame(frame);
attachHands(api, { onCamera: () => {} });
