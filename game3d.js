import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

/* ============================================================
   KAREN 💙 · Aros sobre las Playas
   Juego aéreo 3D: despega desde un barco, cruza 12 aros
   giratorios sobre las playas y completa la vuelta a la isla.
   ============================================================ */

const $ = id => document.getElementById(id);
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
const seeded = n => { const x = Math.sin(n * 999.17) * 10000; return x - Math.floor(x); };
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

const ISLAND_BLOBS = [
  { x: 60, z: -45, rx: 98, rz: 62, h: 11.5 },
  { x: 150, z: 18, rx: 56, rz: 46, h: 8.5 },
  { x: 82, z: 32, rx: 64, rz: 28, h: 5.5 },
  { x: 112, z: -112, rx: 48, rz: 34, h: 8.0 }
];
const SHIP = { x: -120, z: 126, deckY: 6.0 };
const START_POS = v3(SHIP.x, SHIP.deckY + 1.18, SHIP.z + 4);
const SUN_DIR = v3(-0.42, 0.62, -0.66).normalize();
const HORIZON = new THREE.Color('#c9e9f1');

function terrainHeightAt(x, z) {
  let h = -1.8;
  for (const b of ISLAND_BLOBS) {
    const d = Math.hypot((x - b.x) / b.rx, (z - b.z) / b.rz);
    if (d >= 1.15) continue;
    const fall = Math.max(0, 1 - d);
    const n = Math.sin(x * .11 + z * .08) * .5 + Math.sin(x * .23 - z * .17 + 1.7) * .28;
    const v = b.h * Math.pow(fall, .86) - 1.25 + n * .55 * Math.pow(fall, .35);
    if (v > h) h = v;
  }
  return h;
}

/* ---------- Renderer ---------- */
const canvas = $('canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, innerHeight < 520 ? 1.25 : 1.65));
renderer.setSize(innerWidth, innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#9fd4ef');
scene.fog = new THREE.Fog(HORIZON.getHex(), 260, 640);

const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.12, 950);
camera.position.set(-185, 42, 218);
camera.lookAt(70, 26, -70);
scene.add(camera);

/* ---------- Luces ---------- */
scene.add(new THREE.HemisphereLight('#dff5ff', '#5f7f70', 1.42));
const sunLight = new THREE.DirectionalLight('#fff0cd', 2.65);
sunLight.position.copy(SUN_DIR).multiplyScalar(170).add(v3(45, 0, -25));
sunLight.target.position.set(45, 0, -25);
sunLight.castShadow = true;
const shadowRes = Math.min(innerWidth, innerHeight) < 700 ? 1024 : 2048;
sunLight.shadow.mapSize.set(shadowRes, shadowRes);
sunLight.shadow.camera.left = -185;
sunLight.shadow.camera.right = 185;
sunLight.shadow.camera.top = 170;
sunLight.shadow.camera.bottom = -150;
sunLight.shadow.camera.near = 20;
sunLight.shadow.camera.far = 420;
sunLight.shadow.bias = -0.0006;
sunLight.shadow.normalBias = 0.04;
scene.add(sunLight, sunLight.target);
const fillLight = new THREE.DirectionalLight('#9dd9ff', .38);
fillLight.position.set(120, 55, 130);
scene.add(fillLight);

/* ---------- Cielo ---------- */
const skyUniforms = { uSunDir: { value: SUN_DIR } };
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(760, 32, 20),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uSunDir;
      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 zen = vec3(0.028, 0.19, 0.56);
        vec3 mid = vec3(0.10, 0.41, 0.76);
        vec3 horizon = vec3(0.52, 0.78, 0.88);
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.28, h));
        col = mix(col, zen, smoothstep(0.18, 0.9, h));
        float sa = max(dot(dir, uSunDir), 0.0);
        col += vec3(1.0, 0.82, 0.55) * pow(sa, 12.0) * 0.22;
        col += vec3(1.0, 0.90, 0.68) * pow(sa, 120.0) * 0.55;
        col += vec3(1.0, 0.97, 0.86) * smoothstep(0.9990, 0.9997, sa) * 3.2;
        if (dir.y < 0.0) col = mix(horizon, vec3(0.42, 0.68, 0.79), min(1.0, -dir.y * 4.0));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
);
sky.renderOrder = -10;
scene.add(sky);

/* ---------- Mar animado ---------- */
const seaUniforms = {
  uTime: { value: 0 },
  uSunDir: { value: SUN_DIR },
  uDeep: { value: new THREE.Color('#0b5f8d') },
  uShallow: { value: new THREE.Color('#47c9d2') },
  uHorizon: { value: HORIZON },
  uBlobs: { value: ISLAND_BLOBS.map(b => new THREE.Vector4(b.x, b.z, b.rx * 1.02, b.rz * 1.02)) }
};
const seaGeo = new THREE.PlaneGeometry(1700, 1700, 110, 110);
seaGeo.rotateX(-Math.PI / 2);
const sea = new THREE.Mesh(seaGeo, new THREE.ShaderMaterial({
  uniforms: seaUniforms, fog: false,
  vertexShader: `
    uniform float uTime;
    varying vec3 vWorld;
    varying vec3 vNormalW;
    void main() {
      vec3 p = position;
      float t = uTime;
      float w1 = sin(p.x * 0.085 + t * 0.9);
      float w2 = sin(p.z * 0.11 - t * 0.75);
      float w3 = sin((p.x + p.z) * 0.045 + t * 0.5);
      p.y += w1 * 0.17 + w2 * 0.12 + w3 * 0.28;
      vec4 wp = modelMatrix * vec4(p, 1.0);
      vWorld = wp.xyz;
      float dx = cos(p.x * 0.085 + t * 0.9) * 0.085 * 0.17 + cos((p.x + p.z) * 0.045 + t * 0.5) * 0.045 * 0.28;
      float dz = cos(p.z * 0.11 - t * 0.75) * 0.11 * 0.12 + cos((p.x + p.z) * 0.045 + t * 0.5) * 0.045 * 0.28;
      vNormalW = normalize(vec3(-dx, 1.0, -dz));
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: `
    uniform float uTime;
    uniform vec3 uSunDir, uDeep, uShallow, uHorizon;
    uniform vec4 uBlobs[4];
    varying vec3 vWorld;
    varying vec3 vNormalW;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    void main() {
      vec3 viewDir = normalize(cameraPosition - vWorld);
      vec2 q = vWorld.xz;
      float n = noise(q * 0.06 + vec2(uTime * 0.03, -uTime * 0.02));
      float rip = noise(q * 0.42 + vec2(uTime * 0.16, uTime * 0.1));
      vec3 nrm = normalize(vNormalW + vec3(rip - 0.5, 0.0, n - 0.5) * 0.25);
      float isl = -1.0;
      for (int i = 0; i < 4; i++) {
        vec2 d = (q - uBlobs[i].xy) / uBlobs[i].zw;
        isl = max(isl, 1.0 - length(d));
      }
      float shore = smoothstep(-0.02, 0.6, isl);
      vec3 base = mix(uDeep, uShallow, clamp(shore * 0.9 + n * 0.14, 0.0, 1.0));
      base = mix(base, vec3(0.36, 0.84, 0.82), smoothstep(0.72, 1.0, shore) * 0.28);
      vec3 halfV = normalize(uSunDir + viewDir);
      float spec = pow(max(dot(nrm, halfV), 0.0), 130.0);
      float glint = pow(max(dot(nrm, halfV), 0.0), 20.0) * smoothstep(0.7, 1.0, noise(q * 0.85 + vec2(uTime * 0.45, -uTime * 0.3)));
      float fres = pow(1.0 - max(dot(nrm, viewDir), 0.0), 3.0);
      vec3 col = base + vec3(0.76, 0.92, 1.0) * fres * 0.32;
      col += vec3(1.0, 0.9, 0.7) * (spec * 1.9 + glint * 0.85);
      float foamBand = smoothstep(-0.004, 0.02, isl) * (1.0 - smoothstep(0.025, 0.085, isl));
      float foamNoise = 0.55 + 0.45 * sin(uTime * 1.25 + q.x * 0.2 + q.y * 0.13 + n * 5.0);
      col = mix(col, vec3(0.96, 1.0, 0.99), clamp(foamBand * foamNoise * 0.7, 0.0, 0.7));
      float fogF = smoothstep(250.0, 720.0, length(cameraPosition - vWorld));
      col = mix(col, uHorizon, fogF);
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
}));
sea.geometry.translate(50, 0, -20);
scene.add(sea);

/* ---------- Materiales y helpers de modelado ---------- */
const mat = (color, roughness = .86, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
function makeMesh(geometry, material, parent, x = 0, y = 0, z = 0, cast = true, receive = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}
const sharedSphere = new THREE.SphereGeometry(1, 14, 10);
const sharedSphereLo = new THREE.SphereGeometry(1, 9, 7);
const sharedBox = new THREE.BoxGeometry(1, 1, 1);
function ellipsoid(parent, x, y, z, sx, sy, sz, material, low = false) {
  const mesh = makeMesh(low ? sharedSphereLo : sharedSphere, material, parent, x, y, z);
  mesh.scale.set(sx, sy, sz);
  return mesh;
}
function box(parent, x, y, z, sx, sy, sz, material, cast = true) {
  const mesh = makeMesh(sharedBox, material, parent, x, y, z, cast);
  mesh.scale.set(sx, sy, sz);
  return mesh;
}
function cylinder(parent, x, y, z, rt, rb, h, material, seg = 10, cast = true) {
  return makeMesh(new THREE.CylinderGeometry(rt, rb, h, seg), material, parent, x, y, z, cast);
}

/* ---------- Isla y playas ---------- */
const terrainCenter = { x: 85, z: -40 };
const terrainW = 330, terrainD = 280, terrainSegX = 158, terrainSegZ = 134;
const terrainGeo = new THREE.PlaneGeometry(terrainW, terrainD, terrainSegX, terrainSegZ);
terrainGeo.rotateX(-Math.PI / 2);
{
  const pos = terrainGeo.attributes.position;
  const colors = [];
  const wetSand = new THREE.Color('#c4ae7a');
  const sand = new THREE.Color('#f4e2b1');
  const warmSand = new THREE.Color('#ecd49c');
  const dune = new THREE.Color('#b8b779');
  const grassA = new THREE.Color('#4f8247');
  const grassB = new THREE.Color('#769d55');
  const rock = new THREE.Color('#8c8873');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + terrainCenter.x;
    const wz = pos.getZ(i) + terrainCenter.z;
    const h = terrainHeightAt(wx, wz);
    pos.setY(i, h);
    const n1 = Math.sin(wx * .09 + wz * .13) * .5 + .5;
    const n2 = Math.sin(wx * .31 - wz * .23) * .5 + .5;
    if (h < .5) {
      c.copy(wetSand).lerp(sand, smooth(h, -.25, .5));
    } else if (h < 2.1) {
      c.copy(sand).lerp(warmSand, n1 * .55).lerp(dune, smooth(h, 1.25, 2.1) * .7);
    } else if (h < 3.8) {
      c.copy(dune).lerp(grassA, smooth(h, 2.1, 3.8));
    } else {
      c.copy(grassA).lerp(grassB, clamp(n1 * .75 + n2 * .25, 0, 1));
      c.lerp(rock, smooth(h, 7.0, 10.2) * (.35 + n2 * .35));
    }
    const shade = .92 + n2 * .12;
    colors.push(c.r * shade, c.g * shade, c.b * shade);
  }
  terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();
}
const terrain = new THREE.Mesh(terrainGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }));
terrain.position.set(terrainCenter.x, 0, terrainCenter.z);
terrain.receiveShadow = true;
scene.add(terrain);

/* Espuma en la orilla */
const foamRings = [];
{
  const foamMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .36, depthWrite: false, side: THREE.DoubleSide });
  const ringGeo = new THREE.RingGeometry(.955, 1.02, 72);
  ringGeo.rotateX(-Math.PI / 2);
  ISLAND_BLOBS.forEach((b, i) => {
    const ring = new THREE.Mesh(ringGeo, foamMat.clone());
    ring.position.set(b.x, .11, b.z);
    ring.scale.set(b.rx * 1.02, 1, b.rz * 1.02);
    ring.renderOrder = 1;
    scene.add(ring);
    foamRings.push({ mesh: ring, base: 1.02, phase: i * 1.7 });
  });
}

/* Materiales de vegetación y playa */
const matTrunk = mat('#7d5b3a', .95);
const matTrunkDark = mat('#66472f', .95);
const matLeaf = mat('#3f7c3f', .82);
const matLeaf2 = mat('#5b9c4a', .82);
const matLeaf3 = mat('#2f693a', .84);
const matCoconut = mat('#5a3c25', .9);
const matRock = mat('#8e8b7e', .95);
const matRockDark = mat('#716f65', .95);

function makePalm(seed) {
  const g = new THREE.Group();
  const h = 5.6 + seeded(seed) * 2.6;
  const lean = (seeded(seed + 4) - .5) * .6;
  const segs = 5;
  let x = 0, y = 0;
  for (let i = 0; i < segs; i++) {
    const segH = h / segs;
    const r0 = .24 - i * .032;
    const seg = cylinder(g, x + lean * i * .08, y + segH / 2, 0, r0 * .86, r0, segH * 1.04, i % 2 ? matTrunk : matTrunkDark, 7);
    seg.rotation.z = -lean * (i + .5) * .16;
    x += lean * (i + 1) * .1;
    y += segH;
  }
  const crown = new THREE.Group();
  crown.position.set(x, y, 0);
  g.add(crown);
  for (let i = 0; i < 8; i++) {
    const ang = i * Math.PI * 2 / 8 + seeded(seed + i) * .3;
    const frond = new THREE.Group();
    frond.rotation.y = ang;
    const leafMat = i % 3 === 0 ? matLeaf3 : (i % 2 ? matLeaf : matLeaf2);
    const blade = makeMesh(new THREE.ConeGeometry(.55, 3.7, 4), leafMat, frond, 0, .05, 1.55, true, false);
    blade.rotation.x = Math.PI / 2 + .24;
    blade.scale.set(.34, 1, 1);
    const blade2 = makeMesh(new THREE.ConeGeometry(.38, 2.9, 4), leafMat, frond, 0, -.25, 1.35, true, false);
    blade2.rotation.x = Math.PI / 2 + .48;
    blade2.scale.set(.3, 1, 1);
    crown.add(frond);
  }
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1;
    ellipsoid(crown, Math.cos(a) * .32, -.28, Math.sin(a) * .32, .2, .22, .2, matCoconut, true);
  }
  g.scale.setScalar(.9 + seeded(seed + 9) * .28);
  return g;
}

const umbrellas = [];
function makeBeachSpot(seed) {
  const g = new THREE.Group();
  const palette = ['#ff6b57', '#ffd166', '#39b7e8', '#ff8fa3', '#f9f4e6', '#49c5a5'];
  const color = palette[Math.floor(seeded(seed) * palette.length)];
  const pole = cylinder(g, 0, .95, 0, .055, .07, 1.9, mat('#e8e3d4', .7), 6, false);
  pole.rotation.z = (seeded(seed + 2) - .5) * .22;
  const canopy = makeMesh(new THREE.ConeGeometry(1.8, .72, 10, 1, true), mat(color, .8, { side: THREE.DoubleSide }), g, 0, 1.92, 0, true, false);
  canopy.rotation.z = pole.rotation.z * .6;
  canopy.rotation.y = seeded(seed + 5) * 2;
  // Radios claros de la sombrilla
  const top = new THREE.Mesh(new THREE.SphereGeometry(.11, 8, 6), mat('#fff7e5', .7));
  top.position.set(0, 2.3, 0); g.add(top);
  // Toalla
  const towel = box(g, 1.9, .09, .55, 1.1, .05, 2.5, mat(color, .9), false);
  towel.rotation.y = -.35 + seeded(seed + 7) * .5;
  const towelStripe = box(towel, 0, .03, 0, .3, .06, 2.5, mat('#fff8ea', .9), false);
  g.rotation.y = seeded(seed + 11) * Math.PI * 2;
  return g;
}

/* Colocación de palmeras, sombrillas y rocas */
const propsGroup = new THREE.Group();
scene.add(propsGroup);
{
  // Palmeras: borde de arena y zona verde.
  let planted = 0;
  for (let i = 0; i < 170 && planted < 30; i++) {
    const b = ISLAND_BLOBS[Math.floor(seeded(i + 11) * ISLAND_BLOBS.length)];
    const a = seeded(i + 23) * Math.PI * 2;
    const r = .55 + seeded(i + 37) * .37;
    const x = b.x + Math.cos(a) * b.rx * r;
    const z = b.z + Math.sin(a) * b.rz * r;
    if (terrainHeightAt(x, z) < .85 || terrainHeightAt(x, z) > 5.6) continue;
    if (Math.hypot(x - SHIP.x, z - SHIP.z) < 70) continue;
    const palm = makePalm(i + 3);
    palm.position.set(x, terrainHeightAt(x, z) - .12, z);
    palm.rotation.y = seeded(i + 53) * Math.PI * 2;
    palm.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
    propsGroup.add(palm);
    planted++;
  }
  // Sombrillas y toallas en playas accesibles.
  let spots = 0;
  for (let i = 0; i < 160 && spots < 14; i++) {
    const b = ISLAND_BLOBS[i % 3];
    const a = seeded(i + 61) * Math.PI * 2;
    const r = .79 + seeded(i + 73) * .12;
    const x = b.x + Math.cos(a) * b.rx * r;
    const z = b.z + Math.sin(a) * b.rz * r;
    const h = terrainHeightAt(x, z);
    if (h < .35 || h > 2.2) continue;
    if (Math.hypot(x - SHIP.x, z - SHIP.z) < 80) continue;
    let close = false;
    for (const u of umbrellas) if (Math.hypot(u.position.x - x, u.position.z - z) < 11) close = true;
    if (close) continue;
    const spot = makeBeachSpot(i + 17);
    spot.position.set(x, h, z);
    propsGroup.add(spot);
    umbrellas.push(spot);
    spots++;
  }
  // Rocas costeras y matorrales.
  for (let i = 0; i < 46; i++) {
    const b = ISLAND_BLOBS[i % ISLAND_BLOBS.length];
    const a = seeded(i + 101) * Math.PI * 2;
    const r = .7 + seeded(i + 131) * .34;
    const x = b.x + Math.cos(a) * b.rx * r;
    const z = b.z + Math.sin(a) * b.rz * r;
    const h = terrainHeightAt(x, z);
    if (h < -.15 || h > 4.2) continue;
    const rock = new THREE.Group();
    const s = .5 + seeded(i + 149) * 1.6;
    for (let k = 0; k < 3; k++) {
      const m = makeMesh(new THREE.DodecahedronGeometry(.7, 0), k % 2 ? matRock : matRockDark, rock, (seeded(i + k) - .5) * 1.1, .25, (seeded(i + k + 5) - .5) * .9);
      m.scale.set(1.1 + seeded(i + k + 9) * .5, .7 + seeded(i + k + 13) * .5, .8 + seeded(i + k + 17) * .4);
      m.rotation.set(seeded(i + k) * 2, seeded(i + k + 3) * 3, .2);
    }
    rock.position.set(x, Math.max(-.1, h), z);
    rock.scale.setScalar(s);
    propsGroup.add(rock);
  }
}

/* Nubes */
const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#dcefff', emissiveIntensity: .22, transparent: true, opacity: .94 });
const clouds = [];
{
  const puffGeo = new THREE.SphereGeometry(1, 10, 8);
  for (let i = 0; i < 13; i++) {
    const g = new THREE.Group();
    const scale = .8 + seeded(i + 201) * 1.25;
    const count = 4 + Math.floor(seeded(i + 207) * 3);
    for (let k = 0; k < count; k++) {
      const puff = new THREE.Mesh(puffGeo, cloudMat);
      puff.position.set((k - count / 2) * 2.6 + seeded(i + k + 11) * 1.2, (seeded(i + k + 21) - .5) * 1.1, (seeded(i + k + 31) - .5) * 2.0);
      puff.scale.set(3.3 + seeded(i + k + 41) * 2.2, 1.5 + seeded(i + k + 51) * .9, 2.1 + seeded(i + k + 61) * 1.1);
      g.add(puff);
    }
    g.position.set(-280 + seeded(i + 211) * 650, 46 + seeded(i + 221) * 48, -260 + seeded(i + 231) * 480);
    g.scale.setScalar(scale);
    g.userData.speed = 1.0 + seeded(i + 241) * 1.4;
    scene.add(g);
    clouds.push(g);
  }
}

/* ============================================================
   BARCO · punto de partida
   ============================================================ */
const shipGroup = new THREE.Group();
shipGroup.position.set(SHIP.x, 0, SHIP.z);
scene.add(shipGroup);
const shipFoam = [];
{
  const hullMat = mat('#f4f2e8', .5, { metalness: .08 });
  const shadeMat = mat('#d8dfe0', .58, { metalness: .05 });
  const navyMat = mat('#123f63', .5, { metalness: .18 });
  const redMat = mat('#bf4a3a', .58, { metalness: .06 });
  const glassMat = mat('#174f72', .14, { metalness: .55, roughness: .14 });
  const woodMat = mat('#b9976e', .82);
  const deckMat = mat('#c8b691', .8);
  const shape = new THREE.Shape();
  shape.moveTo(-7.2, -31); shape.lineTo(7.2, -31); shape.lineTo(7.8, 15);
  shape.quadraticCurveTo(7.4, 27, 0, 38);
  shape.quadraticCurveTo(-7.4, 27, -7.8, 15);
  shape.closePath();
  const hullGeo = new THREE.ExtrudeGeometry(shape, { depth: SHIP.deckY, bevelEnabled: true, bevelThickness: .2, bevelSize: .2, bevelSegments: 2, curveSegments: 10 });
  hullGeo.rotateX(-Math.PI / 2);
  hullGeo.translate(0, -.2, 0);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.castShadow = true; hull.receiveShadow = true; shipGroup.add(hull);
  const lowerBand = new THREE.Mesh(hullGeo, navyMat);
  lowerBand.scale.y = .27; lowerBand.position.y = -.4; lowerBand.castShadow = true; shipGroup.add(lowerBand);
  const lowerRed = new THREE.Mesh(hullGeo, redMat);
  lowerRed.scale.y = .075; lowerRed.position.y = -.4; shipGroup.add(lowerRed);

  // Cubierta y pista de despegue
  const deck = box(shipGroup, 0, SHIP.deckY + .04, -2, 12.6, .12, 50, deckMat, false);
  deck.rotation.y = 0;
  box(shipGroup, 0, SHIP.deckY + .11, -8, 6.2, .06, 55, woodMat, false);
  box(shipGroup, 0, SHIP.deckY + .155, -8, 5.7, .025, 54, mat('#91845f', .9), false);
  for (let z = -33; z <= 18; z += 5.5) {
    box(shipGroup, 0, SHIP.deckY + .18, z, .22, .025, 2.3, mat('#fff3d0', .8, { emissive: '#fff1cf', emissiveIntensity: .25 }), false);
  }
  for (const side of [-1, 1]) {
    box(shipGroup, side * 2.85, SHIP.deckY + .18, -8, .1, .025, 54, mat('#ffd166', .8), false);
  }
  // Flecha de pista hacia la proa
  for (let i = 0; i < 3; i++) {
    const chevron = box(shipGroup, 0, SHIP.deckY + .185, -30 + i * 1.25, 1.5 - i * .3, .025, .22, mat('#fff3d0', .8), false);
  }
  // Barandillas
  const railMat = mat('#f1efe5', .45, { metalness: .2 });
  for (const side of [-1, 1]) {
    for (let z = -27; z <= 16; z += 5.4) {
      cylinder(shipGroup, side * 6.8, SHIP.deckY + .55, z, .045, .055, 1.0, railMat, 5, false);
    }
    box(shipGroup, side * 6.8, SHIP.deckY + 1.02, -5, .07, .07, 44, railMat, false);
  }

  // Superestructura en popa
  for (const side of [-1, 1]) {
    for (let z = -17; z <= 18; z += 3.5) {
      box(shipGroup, side * 7.42, 3.6, z, .12, .75, 1.9, glassMat, false);
      box(shipGroup, side * 7.43, 5.0, z, .12, .35, 1.9, shadeMat, false);
    }
  }
  // Nombre en el casco
  const hullName = makeLabelPlane('KAREN 💙', 7.2, 1.75, '#0e3d65', '#fff7e8', 56);
  hullName.position.set(7.48, 2.95, 4);
  hullName.rotation.y = Math.PI / 2;
  shipGroup.add(hullName);
  const hullName2 = makeLabelPlane('KAREN 💙', 7.2, 1.75, '#0e3d65', '#fff7e8', 56);
  hullName2.position.set(-7.48, 2.95, 4);
  hullName2.rotation.y = -Math.PI / 2;
  shipGroup.add(hullName2);

  box(shipGroup, 0, SHIP.deckY + 1.75, 25.5, 10.6, 3.4, 8.4, hullMat);
  box(shipGroup, 0, SHIP.deckY + 4.3, 26, 8.4, 2.5, 6.2, shadeMat);
  box(shipGroup, 0, SHIP.deckY + 6.25, 24.2, 6.7, 1.65, 3.1, hullMat);
  // Ventanas del puente
  box(shipGroup, 0, SHIP.deckY + 6.35, 22.62, 6.2, .72, .08, glassMat, false);
  for (const side of [-1, 1]) {
    box(shipGroup, side * 3.38, SHIP.deckY + 6.35, 24.2, .08, .72, 2.4, glassMat, false);
  }
  // Niveles de ventanas
  for (const level of [SHIP.deckY + 1.85, SHIP.deckY + 4.25]) {
    for (let i = 0; i < 7; i++) {
      box(shipGroup, (i - 3) * 1.3, level, 21.28, .85, .52, .08, glassMat, false);
    }
  }
  // Chimenea y mástil
  const funnel = cylinder(shipGroup, 1.6, SHIP.deckY + 7.6, 27.4, .95, 1.15, 3.6, navyMat, 14);
  funnel.rotation.z = -.07;
  cylinder(shipGroup, 1.7, SHIP.deckY + 8.2, 27.4, .97, .97, .55, redMat, 14, false).rotation.z = -.07;
  cylinder(shipGroup, 1.62, SHIP.deckY + 9.42, 27.4, .88, .98, .1, mat('#e9e7dc', .5), 14, false);
  cylinder(shipGroup, -2.4, SHIP.deckY + 8.5, 25.6, .05, .08, 4.2, railMat, 6, false);
  box(shipGroup, -2.4, SHIP.deckY + 10.1, 25.6, 1.9, .08, .08, railMat, false);
  const radar = box(shipGroup, -2.4, SHIP.deckY + 10.2, 25.6, 1.25, .12, .5, hullMat, false);
  radar.rotation.y = .5;
  // Botes salvavidas
  for (const side of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      const boat = ellipsoid(shipGroup, side * 5.7, SHIP.deckY + 2.0, 24 + i * 4.2, .7, .45, 1.45, mat('#ff8a4c', .6), true);
      box(shipGroup, side * 5.7, SHIP.deckY + 2.5, 24 + i * 4.2, 1.1, .1, 2.5, railMat, false);
    }
  }
  // Espuma alrededor del casco
  const ringGeo = new THREE.RingGeometry(.9, 1.04, 70);
  ringGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 2; i++) {
    const foam = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: i ? .22 : .42, depthWrite: false, side: THREE.DoubleSide }));
    foam.position.set(0, .15 + i * .02, 2);
    foam.scale.set(10.2 + i * 1.3, 1, 38 + i * 2.6);
    foam.renderOrder = 1;
    shipGroup.add(foam);
    shipFoam.push(foam);
  }
}

/* ============================================================
   AVIONETA · modelo procedural
   ============================================================ */
function createPlaneModel(opts = {}) {
  const root = new THREE.Group();
  const bodyMat = mat(opts.body || '#fbf7ec', .48, { metalness: .08 });
  const accentMat = mat(opts.accent || '#1e83c8', .42, { metalness: .12 });
  const darkMat = mat('#173247', .5, { metalness: .15 });
  const glassMat = mat('#194f73', .12, { metalness: .6, roughness: .12 });
  const tireMat = mat('#262b30', .92);
  const metalMat = mat('#c9d3d8', .36, { metalness: .55 });

  // Fuselaje
  ellipsoid(root, 0, 0, 0, .6, .62, 2.3, bodyMat, false);
  const nose = cylinder(root, 0, 0, -2.12, .35, .58, .95, accentMat, 14);
  nose.rotation.x = Math.PI / 2;
  const tailCone = makeMesh(new THREE.ConeGeometry(.42, 2.05, 10), bodyMat, root, 0, .08, 2.36);
  tailCone.rotation.x = Math.PI / 2;
  tailCone.scale.set(1, 1, .86);

  // Ala alta con forma alar suave
  const ws = new THREE.Shape();
  ws.moveTo(-2.78, .14);
  ws.quadraticCurveTo(-2.86, -.34, -2.45, -.46);
  ws.lineTo(-.55, -.68);
  ws.quadraticCurveTo(0, -.74, .55, -.68);
  ws.lineTo(2.45, -.46);
  ws.quadraticCurveTo(2.86, -.34, 2.78, .14);
  ws.quadraticCurveTo(1.5, .34, 0, .38);
  ws.quadraticCurveTo(-1.5, .34, -2.78, .14);
  const wingGeo = new THREE.ExtrudeGeometry(ws, { depth: .15, bevelEnabled: true, bevelThickness: .045, bevelSize: .045, bevelSegments: 2, curveSegments: 8 });
  wingGeo.rotateX(-Math.PI / 2);
  const wing = new THREE.Mesh(wingGeo, bodyMat);
  wing.position.set(0, .56, -.22);
  wing.castShadow = true; wing.receiveShadow = true;
  root.add(wing);
  for (const side of [-1, 1]) {
    ellipsoid(root, side * 2.42, .62, -.2, .34, .1, .56, accentMat, true);
    // Struts del ala
    const strut = cylinder(root, side * 1.05, .22, -.3, .045, .05, 1.02, metalMat, 6);
    strut.rotation.z = side * .4;
    // Franja de identificación
    box(root, side * .59, .16, -.18, .025, .22, .9, accentMat, false);
  }
  // Cabina y piloto
  ellipsoid(root, 0, .5, -.72, .4, .33, .62, glassMat, false);
  box(root, 0, .63, -.75, .06, .035, 1.18, bodyMat, false);
  ellipsoid(root, 0, .45, -.48, .16, .18, .15, mat('#5a3c2c', .85), true);
  ellipsoid(root, 0, .6, -.48, .19, .1, .19, mat('#d8b16e', .8), true);
  // Pequeños detalles de cabina
  for (const side of [-1, 1]) {
    ellipsoid(root, side * .58, .22, .38, .035, .16, .26, darkMat, true);
    ellipsoid(root, side * .56, .25, 1.18, .03, .13, .2, darkMat, true);
  }
  // Cola vertical
  const finShape = new THREE.Shape();
  finShape.moveTo(-1.5, 0); finShape.lineTo(-2.48, 0); finShape.lineTo(-2.42, 1.0); finShape.lineTo(-1.92, 1.0); finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: .12, bevelEnabled: true, bevelThickness: .025, bevelSize: .025, bevelSegments: 2 });
  finGeo.rotateY(Math.PI / 2);
  finGeo.translate(-.06, 0, 0);
  const fin = new THREE.Mesh(finGeo, accentMat);
  fin.position.set(0, .42, 0);
  fin.castShadow = true; root.add(fin);
  box(root, 0, 1.32, 2.22, .14, .16, .55, bodyMat, false);
  // Estabilizador horizontal
  ellipsoid(root, 0, .5, 2.22, 1.38, .075, .46, bodyMat, true);
  for (const side of [-1, 1]) ellipsoid(root, side * 1.18, .5, 2.26, .28, .065, .4, accentMat, true);

  // Hélice
  const prop = new THREE.Group();
  prop.position.set(0, 0, -2.62);
  cylinder(prop, 0, 0, 0, .18, .24, .28, accentMat, 10).rotation.x = Math.PI / 2;
  const spinner = makeMesh(new THREE.ConeGeometry(.25, .52, 12), bodyMat, prop, 0, 0, -.32);
  spinner.rotation.x = -Math.PI / 2;
  for (let i = 0; i < 2; i++) {
    const blade = box(prop, 0, i ? -.86 : .86, -.08, .16, 1.72, .045, darkMat, false);
    blade.rotation.z = 0;
  }
  root.add(prop);

  // Tren de aterrizaje
  const wheels = [];
  for (const side of [-1, 1]) {
    const strut = cylinder(root, side * .72, -.58, -.3, .045, .055, .82, metalMat, 6);
    strut.rotation.z = side * -.22;
    const wheel = cylinder(root, side * .79, -.92, -.28, .28, .28, .17, tireMat, 12);
    wheel.rotation.z = Math.PI / 2;
    wheels.push(wheel);
    ellipsoid(root, side * .79, -.92, -.28, .13, .13, .5, mat('#c8d0d5', .4, { metalness: .4 }), true).rotation.z = Math.PI / 2;
  }
  cylinder(root, 0, -.52, -1.72, .04, .05, .76, metalMat, 6);
  const noseWheel = cylinder(root, 0, -.9, -1.72, .23, .23, .15, tireMat, 10);
  noseWheel.rotation.z = Math.PI / 2;
  wheels.push(noseWheel);

  root.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  root.userData = { prop, wheels, bodyMat, accentMat };
  return root;
}

function makeLabelPlane(text, width, height, fg, bg, fontSize = 64) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = Math.round(1024 * height / width);
  const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height);
  const grd = x.createLinearGradient(0, 0, 0, c.height);
  grd.addColorStop(0, '#ffffff22'); grd.addColorStop(1, '#00000018');
  x.fillStyle = grd; x.fillRect(0, 0, c.width, c.height);
  x.strokeStyle = fg; x.lineWidth = 14; x.strokeRect(14, 14, c.width - 28, c.height - 28);
  x.fillStyle = fg; x.font = `900 ${fontSize}px Arial, sans-serif`;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, c.width / 2, c.height / 2 + 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, toneMapped: false }));
}

/* ---------- Bandera KAREN 💙 para la avioneta de la intro ---------- */
function drawHeart(ctx, cx, cy, size, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size, size);
  ctx.beginPath();
  ctx.moveTo(0, .36);
  ctx.bezierCurveTo(-.17, .2, -.72, -.16, -.72, -.58);
  ctx.bezierCurveTo(-.72, -.94, -.27, -1.0, 0, -.62);
  ctx.bezierCurveTo(.27, -1.0, .72, -.94, .72, -.58);
  ctx.bezierCurveTo(.72, -.16, .17, .2, 0, .36);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}
function makeBannerTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const x = c.getContext('2d');
  const bg = x.createLinearGradient(0, 0, 1024, 256);
  bg.addColorStop(0, '#fffdf5'); bg.addColorStop(.55, '#fdf1d8'); bg.addColorStop(1, '#f3e0bd');
  x.fillStyle = bg; x.fillRect(0, 0, 1024, 256);
  x.strokeStyle = '#155e9c'; x.lineWidth = 14; x.strokeRect(12, 12, 1000, 232);
  x.strokeStyle = '#ffc857'; x.lineWidth = 4; x.strokeRect(30, 30, 964, 196);
  // Estrellas decorativas
  x.fillStyle = '#8fc9ee';
  for (const [px, py, r] of [[64, 62, 11], [76, 198, 8], [952, 192, 10], [944, 60, 8], [510, 48, 6]]) {
    x.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r * .45 : r;
      x.lineTo(px + Math.cos(a) * rad, py + Math.sin(a) * rad);
    }
    x.closePath(); x.fill();
  }
  const text = 'KAREN';
  x.font = '900 138px "Arial Black", Arial, sans-serif';
  const tw = x.measureText(text).width;
  const heartSize = 116, gap = 24;
  const total = tw + gap + heartSize * 1.25;
  const startX = 512 - total / 2;
  const textGrad = x.createLinearGradient(0, 60, 0, 200);
  textGrad.addColorStop(0, '#0d5f9e'); textGrad.addColorStop(1, '#07365b');
  x.fillStyle = textGrad;
  x.textAlign = 'left'; x.textBaseline = 'middle';
  x.shadowColor = 'rgba(4, 42, 74, .18)'; x.shadowBlur = 0; x.shadowOffsetY = 5;
  x.fillText(text, startX, 134);
  x.shadowColor = 'transparent'; x.shadowOffsetY = 0;
  // Corazón azul con volumen
  const hx = startX + tw + gap + heartSize * .62;
  x.save();
  x.translate(hx, 132);
  // sombra
  x.save(); x.translate(4, 7); drawHeart(x, 0, 0, 70, 'rgba(5, 44, 79, .25)'); x.restore();
  const hg = x.createLinearGradient(0, -70, 0, 52);
  hg.addColorStop(0, '#59b3ff'); hg.addColorStop(.5, '#2e8cff'); hg.addColorStop(1, '#1765d8');
  drawHeart(x, 0, 0, 70, hg);
  x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = 5;
  x.beginPath(); x.arc(-28, -36, 15, Math.PI * .9, Math.PI * 1.6); x.stroke();
  x.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const introGroup = new THREE.Group();
camera.add(introGroup);
const introBannerGeo = new THREE.PlaneGeometry(13.6, 3.4, 24, 4);
const introBanner = new THREE.Mesh(introBannerGeo, new THREE.MeshBasicMaterial({ map: makeBannerTexture(), side: THREE.DoubleSide, toneMapped: false, transparent: true }));
introBanner.position.set(-4.3, 0, 0);
introGroup.add(introBanner);
const introPlane = createPlaneModel({ body: '#fff8e8', accent: '#278bd2' });
introPlane.position.set(6.4, .55, 0);
introPlane.rotation.y = -Math.PI / 2 - .16;
introPlane.scale.setScalar(1.18);
introGroup.add(introPlane);
{
  const ropeMat = new THREE.LineBasicMaterial({ color: '#f4fbff', transparent: true, opacity: .9 });
  for (const y of [1.35, -1.35, 0]) {
    const pts = [v3(3.85, .6 + y * .2, .0), v3(3.0, .55 + y * .7, .05), v3(2.15, .5 + y, .02)];
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ropeMat);
    introGroup.add(line);
  }
}
const introBannerPositions = introBannerGeo.attributes.position;
const introBannerBase = new Float32Array(introBannerPositions.array);
function updateIntroBanner(time) {
  for (let i = 0; i < introBannerPositions.count; i++) {
    const bx = introBannerBase[i * 3];
    const by = introBannerBase[i * 3 + 1];
    const wave = Math.sin(bx * .85 - time * 4.4 + by * .5) * .26 * (.35 + (bx + 6.8) / 13.6 * .65);
    introBannerPositions.setZ(i, wave);
  }
  introBannerPositions.needsUpdate = true;
}
introGroup.visible = true;
function layoutIntro() {
  const aspect = innerWidth / innerHeight;
  let scale, x, y;
  if (aspect >= 1.9) { scale = .88; x = 12.4; y = 6.0; }
  else if (aspect >= 1.55) { scale = .98; x = 13.2; y = 6.2; }
  else if (aspect >= 1.15) { scale = .78; x = 10.4; y = 6.3; }
  else if (aspect >= .8) { scale = .58; x = 4.6; y = 6.8; }
  else { scale = .48; x = .6; y = 7.3; }
  introGroup.scale.setScalar(scale);
  introGroup.userData.baseX = x;
  introGroup.userData.baseY = y;
  introGroup.position.set(x, y, -30);
  introGroup.userData.time = 0;
}

/* ============================================================
   CIRCUITO DE AROS
   ============================================================ */
const RING_POINTS = [
  v3(-118, 16, 30), v3(-80, 19, -18), v3(-32, 17, -45), v3(15, 16, -78),
  v3(65, 18, -102), v3(118, 20, -86), v3(172, 18, -48), v3(190, 16, 8),
  v3(140, 16, 36), v3(90, 15, 42), v3(38, 17, 28), v3(-2, 19, 62)
];
const RING_RADIUS = 6.2;
const rings = [];
const ringGroupRoot = new THREE.Group();
scene.add(ringGroupRoot);
const ringStyles = {
  active: { color: '#ffd76f', emissive: '#ff9d1c', intensity: 1.22, opacity: 1, glow: '#ffc14d', glowOpacity: .17, bead: '#fff4c9', beadEmissive: '#ffb52e' },
  future: { color: '#8cebff', emissive: '#1a9ed0', intensity: .78, opacity: .95, glow: '#5fd8ff', glowOpacity: .14, bead: '#d3f8ff', beadEmissive: '#33b8e6' },
  passed: { color: '#6bb8c8', emissive: '#226a7c', intensity: .22, opacity: .22, glow: '#4e9eb0', glowOpacity: .02, bead: '#8ad7e6', beadEmissive: '#1d6780' }
};
const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();

RING_POINTS.forEach((point, i) => {
  const prev = i === 0 ? v3(-120, 15, 70) : RING_POINTS[i - 1];
  const next = RING_POINTS[(i + 1) % RING_POINTS.length];
  const tangent = next.clone().sub(prev).normalize();
  const group = new THREE.Group();
  group.position.copy(point);
  group.quaternion.setFromUnitVectors(v3(0, 0, 1), tangent);
  const torusMat = new THREE.MeshStandardMaterial({ color: '#8cebff', emissive: '#1a9ed0', emissiveIntensity: .8, roughness: .25, metalness: .45, transparent: true, opacity: .95 });
  const torus = new THREE.Mesh(new THREE.TorusGeometry(RING_RADIUS, .4, 12, 48), torusMat);
  torus.castShadow = false;
  group.add(torus);
  const glowMat = new THREE.MeshBasicMaterial({ color: '#5fd8ff', transparent: true, opacity: .14, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const halo = new THREE.Mesh(new THREE.TorusGeometry(RING_RADIUS, .72, 8, 44), glowMat);
  group.add(halo);
  const beadMat = new THREE.MeshStandardMaterial({ color: '#d3f8ff', emissive: '#33b8e6', emissiveIntensity: 1.2, roughness: .3, metalness: .2, transparent: true, opacity: 1 });
  const markerPivot = new THREE.Group();
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2;
    ellipsoid(markerPivot, Math.cos(a) * RING_RADIUS, Math.sin(a) * RING_RADIUS, .12, .44, .44, .44, beadMat, true);
  }
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4;
    const tick = box(markerPivot, Math.cos(a) * (RING_RADIUS + .34), Math.sin(a) * (RING_RADIUS + .34), 0, .52, .12, .12, torusMat, false);
    tick.rotation.z = a;
  }
  group.add(markerPivot);
  const spriteMat = new THREE.SpriteMaterial({ map: glowTex, color: '#ffcf5c', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.scale.set(12, 12, 1);
  group.add(sprite);
  ringGroupRoot.add(group);
  rings.push({ group, torus, torusMat, halo, glowMat, beadMat, markerPivot, sprite, spriteMat, center: point.clone(), normal: tangent.clone(), passed: false, phase: i * .7 });
});

// Haz luminoso sobre el aro activo
const beam = new THREE.Mesh(
  new THREE.CylinderGeometry(.34, .72, 46, 12, 1, true),
  new THREE.MeshBasicMaterial({ color: '#ffb93d', transparent: true, opacity: .115, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
);
beam.visible = false;
scene.add(beam);

function styleRing(ring, styleName) {
  const s = ringStyles[styleName];
  ring.torusMat.color.set(s.color);
  ring.torusMat.emissive.set(s.emissive);
  ring.torusMat.emissiveIntensity = s.intensity;
  ring.torusMat.opacity = s.opacity;
  ring.torusMat.transparent = styleName === 'passed';
  ring.glowMat.color.set(s.glow);
  ring.glowMat.opacity = s.glowOpacity;
  ring.beadMat.color.set(s.bead);
  ring.beadMat.emissive.set(s.beadEmissive);
  ring.beadMat.emissiveIntensity = styleName === 'passed' ? .15 : (styleName === 'active' ? 1.5 : .9);
  ring.beadMat.opacity = styleName === 'passed' ? .2 : 1;
  ring.beadMat.transparent = styleName === 'passed';
  ring.spriteMat.color.set(s.glow);
  ring.spriteMat.opacity = styleName === 'active' ? .1 : 0;
  ring.beadMat.needsUpdate = true;
  ring.torusMat.needsUpdate = true;
  ring.group.visible = true;
}

function updateRingStyles(nextIndex) {
  rings.forEach((ring, i) => {
    if (i < nextIndex) { ring.passed = true; styleRing(ring, 'passed'); }
    else if (i === nextIndex) { ring.passed = false; styleRing(ring, 'active'); }
    else { ring.passed = false; styleRing(ring, 'future'); }
  });
  if (nextIndex >= 0 && nextIndex < rings.length) {
    const c = rings[nextIndex].center;
    beam.position.set(c.x, c.y + 23, c.z);
    beam.visible = true;
  } else {
    beam.visible = false;
  }
}

/* Partículas de los aros */
const burstGeo = new THREE.BufferGeometry();
const BURST_COUNT = 26;
burstGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BURST_COUNT * 3), 3));
const bursts = [];
function spawnBurst(pos, color) {
  if (bursts.length > 5) {
    const old = bursts.shift();
    scene.remove(old.points); old.points.geometry.dispose(); old.points.material.dispose();
  }
  const geo = burstGeo.clone();
  const array = geo.attributes.position.array;
  const vels = [];
  for (let i = 0; i < BURST_COUNT; i++) {
    array[i * 3] = pos.x; array[i * 3 + 1] = pos.y; array[i * 3 + 2] = pos.z;
    const a = Math.random() * Math.PI * 2, b = (Math.random() - .5) * 1.5, s = 7 + Math.random() * 13;
    vels.push(v3(Math.cos(a) * Math.cos(b) * s, Math.sin(b) * s + 3, Math.sin(a) * Math.cos(b) * s));
  }
  geo.attributes.position.needsUpdate = true;
  const matP = new THREE.PointsMaterial({ color, size: .65, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const points = new THREE.Points(geo, matP);
  scene.add(points);
  bursts.push({ points, vels, life: 1, maxLife: 1 });
}

/* ============================================================
   ESTADO DEL JUEGO Y AVIONETA DEL JUGADOR
   ============================================================ */
const BASE_SPEED = 34;
const planeModel = createPlaneModel({ body: '#fff8ea', accent: '#1f83c8' });
planeModel.visible = false;
scene.add(planeModel);

const planePos = START_POS.clone();
const prevPos = START_POS.clone();
const planeForward = v3(0, 0, -1);
const state = {
  phase: 'intro',
  yaw: 0, pitch: 0, roll: 0, speed: 0,
  launchT: 0, timer: 0, score: 0,
  ringIndex: 0, ringCount: 0,
  rollTime: -1, rollDuration: .92,
  finishPending: 0,
  muted: false
};
const keys = {};
let stickActive = false, stickX = 0, stickY = 0;

const overlay = $('overlay');
const guide = $('guide');
const toast = $('toast');
const lowWarn = $('lowWarn');
const INTRO_TITLE = 'Aros sobre las <span class="name">playas</span>';
const INTRO_MESSAGE = 'Despega desde el barco, atraviesa los 12 aros giratorios y da la vuelta a la isla volando sobre playas doradas y aguas turquesa.';
let toastTimeout = null;
let resultStats = null;

function showToast(main, sub = '') {
  toast.innerHTML = sub ? `${main}<small>${sub}</small>` : main;
  toast.classList.add('show');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove('show'), 1450);
}
function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/* ---------- Audio procedural (se activa con el clic de inicio) ---------- */
let audioCtx = null, masterGain = null, engineGain = null, engineOscA = null, engineOscB = null;
let audioStarted = false;
function initAudio() {
  if (audioCtx) {
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return;
  }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audioCtx = new AC();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = state.muted ? 0 : 1;
    masterGain.connect(audioCtx.destination);
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 420; filter.Q.value = .7;
    engineGain = audioCtx.createGain(); engineGain.gain.value = 0;
    engineOscA = audioCtx.createOscillator(); engineOscA.type = 'sawtooth'; engineOscA.frequency.value = 68;
    engineOscB = audioCtx.createOscillator(); engineOscB.type = 'triangle'; engineOscB.frequency.value = 102;
    engineOscA.connect(filter); engineOscB.connect(filter);
    filter.connect(engineGain); engineGain.connect(masterGain);
    engineOscA.start(); engineOscB.start();
    audioStarted = true;
  } catch (err) { /* audio opcional */ }
}
function tone(freq, delay, duration, gainValue = .1, type = 'sine') {
  if (!audioCtx || state.muted) return;
  const now = audioCtx.currentTime + delay;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainValue, now + .015);
  gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
  osc.connect(gain); gain.connect(masterGain);
  osc.start(now); osc.stop(now + duration + .05);
}
function playChime(index) {
  const base = 620 * Math.pow(1.05946, (index * 2) % 12);
  tone(base, 0, .38, .09, 'sine');
  tone(base * 1.5, .055, .34, .055, 'sine');
}
function playFanfare() {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    tone(f, i * .12, .55, .1, i === 3 ? 'triangle' : 'sine');
    if (i === 3) tone(f / 2, .12, .7, .05, 'sine');
  });
}
function playWhoosh() {
  if (!audioCtx || state.muted) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator(); const gain = audioCtx.createGain();
  osc.type = 'sine'; osc.frequency.setValueAtTime(210, now); osc.frequency.exponentialRampToValueAtTime(520, now + .32); osc.frequency.exponentialRampToValueAtTime(180, now + .78);
  gain.gain.setValueAtTime(.0001, now); gain.gain.exponentialRampToValueAtTime(.06, now + .12); gain.gain.exponentialRampToValueAtTime(.0001, now + .8);
  osc.connect(gain); gain.connect(masterGain); osc.start(now); osc.stop(now + .85);
}
function updateAudio() {
  if (!audioCtx || !engineGain) return;
  const flying = state.phase === 'launch' || state.phase === 'flying' || state.phase === 'finishPending';
  const targetGain = flying ? .035 + state.speed * .00045 : 0;
  const now = audioCtx.currentTime;
  engineGain.gain.setTargetAtTime(targetGain, now, .12);
  engineOscA.frequency.setTargetAtTime(66 + state.speed * 1.35, now, .15);
  engineOscB.frequency.setTargetAtTime(98 + state.speed * 2.0, now, .15);
  masterGain.gain.setTargetAtTime(state.muted ? 0 : 1, now, .08);
}

/* ---------- Cámara ---------- */
const camTarget = v3(0, 0, 0);
function chaseCamera(dt, snap = false) {
  const launching = state.phase === 'launch';
  const behind = v3(-Math.sin(state.yaw), 0, Math.cos(state.yaw));
  const desired = v3().copy(planePos).addScaledVector(behind, launching ? 11.4 : 15.2);
  desired.y += launching ? 4.8 : 6.1;
  desired.x += Math.cos(state.yaw) * (-state.roll) * 1.8;
  const look = v3().copy(planePos).addScaledVector(planeForward, 8.5);
  look.y += 2.0;
  if (snap) {
    camera.position.copy(desired);
    camTarget.copy(look);
  } else {
    const alphaPos = 1 - Math.exp(-dt * 3.6);
    const alphaLook = 1 - Math.exp(-dt * 5.2);
    camera.position.lerp(desired, alphaPos);
    camTarget.lerp(look, alphaLook);
  }
  camera.up.set(0, 1, 0);
  camera.lookAt(camTarget);
  if (state.phase !== 'intro') camera.rotateZ(state.roll * .17);
}

/* ---------- Reinicio / inicio de vuelo ---------- */
function resetFlight() {
  planePos.copy(START_POS);
  prevPos.copy(START_POS);
  state.yaw = 0; state.pitch = 0; state.roll = 0;
  state.speed = 0; state.launchT = 0; state.timer = 0;
  state.score = 0; state.ringIndex = 0; state.ringCount = 0;
  state.rollTime = -1; state.finishPending = 0;
  planeForward.set(0, 0, -1);
  planeModel.visible = true;
  planeModel.position.copy(planePos);
  planeModel.rotation.set(0, 0, 0, 'YXZ');
  ringGroupRoot.visible = true;
  updateRingStyles(0);
  lowWarn.classList.remove('show');
  guide.classList.add('hidden');
  ringIndexHud = 0;
}
function beginFlight() {
  if (state.phase !== 'intro' && state.phase !== 'finished') return;
  initAudio();
  resetFlight();
  state.phase = 'launch';
  document.body.classList.add('in-flight');
  introGroup.visible = false;
  overlay.classList.add('hidden');
  overlay.classList.remove('results');
  overlay.classList.add('intro');
  $('title').innerHTML = INTRO_TITLE;
  $('message').textContent = INTRO_MESSAGE;
  $('start').textContent = 'INICIAR VUELO';
  $('start').disabled = false;
  if (resultStats) resultStats.style.display = 'none';
  // La cámara pasa con suavidad desde la vista de la intro hasta la popa del barco.
  camTarget.copy(planePos);
  showToast('🚢 ¡Despegue desde el barco!', 'Cruza los 12 aros sobre las playas');
  playChime(6);
}

/* ---------- Paso de aros ---------- */
const tmpHit = v3();
function passesRing(ring) {
  const c = ring.center, n = ring.normal;
  const d0 = tmpHit.copy(prevPos).sub(c).dot(n);
  const d1 = tmpHit.copy(planePos).sub(c).dot(n);
  if (d0 * d1 > 0) return planePos.distanceTo(c) < RING_RADIUS * .52;
  const t = d0 / (d0 - d1);
  tmpHit.copy(prevPos).lerp(planePos, t);
  return tmpHit.distanceTo(c) <= RING_RADIUS + .35;
}
function passRing(ring) {
  state.ringIndex++;
  state.ringCount++;
  state.score += 100;
  ring.passed = true;
  styleRing(ring, 'passed');
  updateRingStyles(state.ringIndex);
  spawnBurst(ring.center, '#ffd76f');
  playChime(state.ringCount);
  if (state.ringIndex >= rings.length) {
    state.phase = 'finishPending';
    state.finishPending = .95;
    showToast('¡Vuelta completada!', 'KAREN 💙 lo logró');
    guide.classList.add('hidden');
    state.score += 50;
  } else {
    showToast(`¡Aro ${state.ringCount} / ${rings.length}!`, `${state.score} puntos`);
  }
}

function finishFlight() {
  state.phase = 'finished';
  document.body.classList.remove('in-flight');
  state.rollTime = -1;
  planeModel.rotation.set(0, -state.yaw, 0, 'YXZ');
  guide.classList.add('hidden');
  lowWarn.classList.remove('show');
  overlay.classList.remove('hidden');
  overlay.classList.remove('intro');
  overlay.classList.add('results');
  $('title').innerHTML = '¡Vuelta completada! <span class="name">KAREN 💙</span>';
  $('message').textContent = 'Cruzaste los 12 aros giratorios y diste la vuelta a la isla volando sobre las playas. La avioneta de KAREN 💙 ya es leyenda del cielo.';
  if (!resultStats) {
    resultStats = document.createElement('div');
    resultStats.id = 'resultStats';
    resultStats.className = 'result-stats';
    $('card').insertBefore(resultStats, $('start'));
  }
  resultStats.innerHTML = `
    <div class="result-stat"><b>${state.timer.toFixed(1)} s</b><span>TIEMPO DE VUELO</span></div>
    <div class="result-stat"><b>${state.score}</b><span>PUNTOS</span></div>
    <div class="result-stat"><b>${state.ringCount} / ${rings.length}</b><span>AROS CRUZADOS</span></div>
    <div class="result-stat"><b>1 vuelta</b><span>ALREDEDOR DE LA ISLA</span></div>`;
  resultStats.style.display = 'grid';
  $('start').textContent = 'VOLAR OTRA VEZ';
  playFanfare();
  spawnBurst(planePos, '#8cebff');
  spawnBurst(planePos, '#ffd76f');
}

let ringIndexHud = 0;
function updateHUD() {
  $('ringCount').textContent = state.ringCount;
  $('ringBar').style.width = `${Math.min(100, state.ringCount / rings.length * 100)}%`;
  $('timeValue').textContent = formatTime(state.timer);
  $('scoreValue').textContent = state.score;
  const flying = state.phase === 'flying' || state.phase === 'finishPending';
  if (flying && state.ringIndex < rings.length) {
    const target = rings[state.ringIndex].center;
    const dx = target.x - planePos.x, dz = target.z - planePos.z, dy = target.y - planePos.y;
    const targetYaw = Math.atan2(dx, -dz);
    let rel = targetYaw - state.yaw;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const deg = rel * 180 / Math.PI - 90;
    $('guideArrow').style.transform = `rotate(${deg.toFixed(1)}deg)`;
    $('guideArrow').style.color = Math.abs(rel) > 2.2 ? '#a33a18' : '#3a2407';
    $('guideText').innerHTML = `Aro ${state.ringIndex + 1} / ${rings.length} · <b>${Math.round(Math.hypot(dx, dy, dz))} m</b>`;
    guide.classList.remove('hidden');
  } else if (state.phase !== 'flying') {
    guide.classList.add('hidden');
  }
  if (state.phase === 'flying') {
    const ground = Math.max(0, terrainHeightAt(planePos.x, planePos.z));
    if (planePos.y - ground < 4.6) lowWarn.classList.add('show'); else lowWarn.classList.remove('show');
  } else {
    lowWarn.classList.remove('show');
  }
}

/* ============================================================
   CONTROLES
   ============================================================ */
function gatherInput() {
  let turn = 0, pitchIn = 0;
  if (keys.d || keys.arrowright) turn += 1;
  if (keys.a || keys.arrowleft) turn -= 1;
  if (keys.w || keys.arrowup) pitchIn += 1;
  if (keys.s || keys.arrowdown) pitchIn -= 1;
  if (stickActive) {
    turn += clamp(stickX * 1.15, -1, 1);
    pitchIn += clamp(-stickY * 1.15, -1, 1);
  }
  return { turn: clamp(turn, -1, 1), pitch: clamp(pitchIn, -1, 1) };
}
function triggerRoll() {
  if (state.phase !== 'flying' || state.rollTime >= 0) return;
  state.rollTime = 0;
  playWhoosh();
}
function toggleMute() {
  initAudio();
  state.muted = !state.muted;
  $('muteBtn').textContent = state.muted ? '🔇' : '🔊';
  if (audioCtx && masterGain) masterGain.gain.setTargetAtTime(state.muted ? 0 : 1, audioCtx.currentTime, .05);
}

addEventListener('keydown', event => {
  const key = event.key.toLowerCase();
  if (key === 'arrowup' || key === 'arrowdown' || key === 'arrowleft' || key === 'arrowright' || event.code === 'Space') {
    event.preventDefault();
  }
  keys[key] = true;
  if (event.code === 'Space') {
    if (!event.repeat) triggerRoll();
  }
  if (key === 'm' && !event.repeat) toggleMute();
  if (key === 'enter' && (state.phase === 'intro' || state.phase === 'finished') && !event.repeat) beginFlight();
});
addEventListener('keyup', event => { keys[event.key.toLowerCase()] = false; });
addEventListener('blur', () => {
  for (const k of Object.keys(keys)) keys[k] = false;
  releaseStick();
});

const joy = $('joystick'), stick = $('stick');
function moveStick(event) {
  const rect = joy.getBoundingClientRect();
  const x = event.clientX - rect.left - rect.width / 2;
  const y = event.clientY - rect.top - rect.height / 2;
  const length = Math.hypot(x, y), limit = 40;
  const scale = length > limit ? limit / length : 1;
  stickX = clamp(x * scale / limit, -1, 1);
  stickY = clamp(y * scale / limit, -1, 1);
  stick.style.transform = `translate(${x * scale}px, ${y * scale}px)`;
}
function releaseStick() {
  stickActive = false; stickX = 0; stickY = 0;
  stick.style.transform = 'translate(0, 0)';
}
joy.addEventListener('pointerdown', event => {
  event.preventDefault();
  stickActive = true;
  try { joy.setPointerCapture(event.pointerId); } catch (err) {}
  moveStick(event);
});
joy.addEventListener('pointermove', event => { if (stickActive) moveStick(event); });
joy.addEventListener('pointerup', event => { event.preventDefault(); releaseStick(); });
joy.addEventListener('pointercancel', releaseStick);
joy.addEventListener('lostpointercapture', releaseStick);
$('loopBtn').addEventListener('pointerdown', event => { event.preventDefault(); triggerRoll(); });
$('muteBtn').addEventListener('click', event => { event.preventDefault(); toggleMute(); });

if (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 || 'ontouchstart' in window) {
  document.body.classList.add('touch-capable');
}

/* ============================================================
   FÍSICA / VUELO
   ============================================================ */
function updateForward() {
  const cp = Math.cos(state.pitch);
  planeForward.set(Math.sin(state.yaw) * cp, Math.sin(state.pitch), -Math.cos(state.yaw) * cp);
}
function updateFlight(dt) {
  if (state.phase === 'launch') {
    state.launchT += dt;
    state.timer += dt;
    state.speed = Math.min(BASE_SPEED, state.launchT * 15.5);
    const pastBow = planePos.z <= SHIP.z - 34;
    state.pitch = pastBow ? damp(state.pitch, .31, 2.5, dt) : 0;
    state.roll = damp(state.roll, 0, 3.2, dt);
    state.yaw = 0;
    updateForward();
    prevPos.copy(planePos);
    planePos.addScaledVector(planeForward, state.speed * dt);
    if (planePos.z > SHIP.z - 34) planePos.y = START_POS.y;
    if (planePos.z < SHIP.z - 58 || state.launchT > 4.9) {
      state.phase = 'flying';
      state.pitch = Math.min(state.pitch, .27);
      showToast('✈️ ¡Despegue!', 'Cruza el primer aro dorado');
      playWhoosh();
    }
  } else if (state.phase === 'flying') {
    const inp = gatherInput();
    state.timer += dt;
    state.yaw += inp.turn * 1.18 * dt;
    if (state.yaw > Math.PI) state.yaw -= Math.PI * 2;
    if (state.yaw < -Math.PI) state.yaw += Math.PI * 2;
    state.roll = damp(state.roll, -inp.turn * .58, 4.8, dt);
    if (Math.abs(inp.pitch) > .05) state.pitch += inp.pitch * .92 * dt;
    else state.pitch = damp(state.pitch, 0, .62, dt);
    state.pitch = clamp(state.pitch, -.62, .62);
    state.speed = damp(state.speed, BASE_SPEED, 1.3, dt);
    updateForward();
    prevPos.copy(planePos);
    planePos.addScaledVector(planeForward, state.speed * dt);
    const ground = terrainHeightAt(planePos.x, planePos.z);
    const minY = Math.max(2.9, ground + 3.2);
    if (planePos.y < minY) {
      planePos.y = minY;
      state.pitch = Math.max(state.pitch, .07);
    }
    if (planePos.y > 86) { planePos.y = 86; state.pitch = Math.min(state.pitch, 0); }
    const bx = planePos.x - 75, bz = planePos.z + 30;
    const bd = Math.hypot(bx, bz);
    if (bd > 345) {
      const k = 345 / bd;
      planePos.x = 75 + bx * k;
      planePos.z = -30 + bz * k;
    }
    const ring = rings[state.ringIndex];
    if (ring && passesRing(ring)) passRing(ring);
  } else if (state.phase === 'finishPending') {
    state.finishPending -= dt;
    state.pitch = damp(state.pitch, 0, 2.1, dt);
    state.roll = damp(state.roll, 0, 3.2, dt);
    state.speed = damp(state.speed, 27, 1.0, dt);
    updateForward();
    prevPos.copy(planePos);
    planePos.addScaledVector(planeForward, state.speed * dt);
    if (state.finishPending <= 0) finishFlight();
  }
  // Mantener la avioneta dentro de una altura razonable en el resto de fases
  if (state.phase !== 'finished') {
    const floor = Math.max(2.7, terrainHeightAt(planePos.x, planePos.z) + 2.8);
    if (planePos.y < floor) planePos.y = floor;
  }
}

function updatePlaneVisual(dt) {
  if (state.phase === 'intro') return;
  planeModel.visible = true;
  planeModel.position.copy(planePos);
  let rollOffset = 0;
  if (state.rollTime >= 0) {
    state.rollTime += dt;
    const p = clamp(state.rollTime / state.rollDuration, 0, 1);
    const eased = p * p * (3 - 2 * p);
    rollOffset = -Math.PI * 2 * eased;
    if (p >= 1) { state.rollTime = -1; rollOffset = 0; }
  }
  planeModel.rotation.set(state.pitch, -state.yaw, state.roll + rollOffset, 'YXZ');
  const active = state.phase === 'launch' || state.phase === 'flying' || state.phase === 'finishPending';
  const propSpeed = active ? 24 + state.speed * .32 : 3.2;
  planeModel.userData.prop.rotation.z += dt * propSpeed;
}

/* Inicio desde el botón */
document.addEventListener('click', event => {
  const btn = event.target && event.target.closest ? event.target.closest('#start') : null;
  if (!btn) return;
  event.preventDefault();
  btn.blur();
  beginFlight();
});

/* ============================================================
   BUCLE PRINCIPAL
   ============================================================ */
let lastFrame = performance.now(), elapsed = 0;
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(Math.max((now - lastFrame) / 1000, 0), .05);
  lastFrame = now;
  elapsed += dt;

  seaUniforms.uTime.value = elapsed;
  sky.position.copy(camera.position);

  for (const cloud of clouds) {
    cloud.position.x += cloud.userData.speed * dt;
    if (cloud.position.x > 420) cloud.position.x = -420;
  }
  foamRings.forEach((f, i) => {
    f.mesh.material.opacity = .28 + Math.sin(elapsed * .85 + f.phase) * .1;
  });
  shipFoam.forEach((f, i) => { f.material.opacity = (i ? .17 : .36) + Math.sin(elapsed * 1.1 + i) * .06; });

  if (state.phase === 'intro') {
    const t = elapsed;
    camera.position.set(-190 + Math.sin(t * .17) * 9, 44 + Math.sin(t * .27) * 1.6, 214 + Math.cos(t * .15) * 7);
    camera.up.set(0, 1, 0);
    camera.lookAt(70 + Math.sin(t * .2) * 5, 25, -70);
    camera.rotateZ(Math.sin(t * .14) * .012);
    introGroup.visible = true;
    introGroup.position.x = introGroup.userData.baseX + Math.sin(t * .5) * .62;
    introGroup.position.y = introGroup.userData.baseY + Math.sin(t * .95) * .3;
    introGroup.rotation.z = Math.sin(t * .58) * .03;
    introGroup.rotation.x = Math.sin(t * .43) * .018;
    introPlane.userData.prop.rotation.z += dt * 27;
    introPlane.rotation.z = Math.sin(t * .8) * .026;
    introBanner.rotation.x = Math.sin(t * .72 + .6) * .055;
    introBanner.position.y = Math.sin(t * .66 + 1) * .08;
    updateIntroBanner(t);
    ringGroupRoot.visible = false;
    beam.visible = false;
    planeModel.visible = false;
  } else {
    if (introGroup.visible) introGroup.visible = false;
    updateFlight(dt);
    updatePlaneVisual(dt);
    chaseCamera(dt);
  }

  // Aros giratorios
  rings.forEach((r, i) => {
    const active = (state.phase === 'flying') && i === state.ringIndex;
    r.markerPivot.rotation.z += dt * (r.passed ? .4 : active ? 2.3 : 1.15);
    const s = active ? 1 + Math.sin(elapsed * 4.6 + r.phase) * .032 : 1;
    r.group.scale.setScalar(s);
    if (active) {
      r.spriteMat.opacity = .09 + Math.sin(elapsed * 5.2) * .035;
    }
  });
  if (beam.visible) {
    beam.rotation.y += dt * .35;
    beam.material.opacity = .09 + Math.sin(elapsed * 3.1) * .03;
  }

  // Partículas
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i];
    b.life -= dt / .95;
    const arr = b.points.geometry.attributes.position.array;
    for (let j = 0; j < b.vels.length; j++) {
      const v = b.vels[j];
      arr[j * 3] += v.x * dt; arr[j * 3 + 1] += v.y * dt; arr[j * 3 + 2] += v.z * dt;
      v.y -= 11 * dt; v.multiplyScalar(1 - dt * .8);
    }
    b.points.geometry.attributes.position.needsUpdate = true;
    b.points.material.opacity = Math.max(0, b.life);
    if (b.life <= 0) {
      scene.remove(b.points);
      b.points.geometry.dispose(); b.points.material.dispose();
      bursts.splice(i, 1);
    }
  }

  updateAudio();
  updateHUD();
  renderer.render(scene, camera);
}

function onResize() {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, h < 520 ? 1.25 : 1.65));
  renderer.setSize(w, h, false);
  if (state.phase === 'intro') layoutIntro();
}
addEventListener('resize', onResize);
addEventListener('orientationchange', () => setTimeout(onResize, 120));

/* ---------- Depuración opcional (?debug=1) ---------- */
if (new URLSearchParams(location.search).has('debug')) {
  window.__karenDebug = {
    state, planePos, rings,
    snapToNextRing() {
      if (state.phase === 'intro' || state.phase === 'finished') {
        window.__karenReady = true;
        beginFlight();
      }
      if (state.phase === 'finishPending') return false;
      if (state.phase === 'launch') {
        state.phase = 'flying';
        state.launchT = 3; state.speed = BASE_SPEED; state.pitch = 0;
        planeModel.visible = true;
      }
      const ring = rings[state.ringIndex];
      if (!ring) return false;
      const n = ring.normal;
      planePos.copy(ring.center).addScaledVector(n, -6.4);
      prevPos.copy(planePos);
      state.yaw = Math.atan2(n.x, -n.z);
      state.pitch = Math.asin(clamp(n.y, -.55, .55));
      state.roll = 0; state.speed = BASE_SPEED; state.rollTime = -1;
      state.phase = 'flying';
      camTarget.copy(planePos);
      return true;
    },
    positions() { return rings.map(r => r.center.toArray()); }
  };
}

/* ---------- Arranque ---------- */
layoutIntro();
updateRingStyles(0);
ringGroupRoot.visible = false;
planeModel.visible = false;
requestAnimationFrame(time => { lastFrame = time; animate(time); });

window.__karenReady = true;
if (window.__karenPendingStart) {
  window.__karenPendingStart = false;
  const startBtn = $('start');
  startBtn.disabled = false;
  startBtn.textContent = 'INICIAR VUELO';
  beginFlight();
}



