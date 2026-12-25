import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

const canvas = document.getElementById('canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.7));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#b7c5bf');
scene.fog = new THREE.Fog('#b7c5bf', 65, 185);
const camera = new THREE.PerspectiveCamera(51, innerWidth / innerHeight, 0.1, 280);
const hemi = new THREE.HemisphereLight('#e8f0e2', '#736148', 2.05);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#ffe1ad', 3.0);
sun.position.set(-34, 58, 28);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -48; sun.shadow.camera.right = 48;
sun.shadow.camera.top = 48; sun.shadow.camera.bottom = -48;
sun.shadow.bias = -0.0002;
scene.add(sun);

const ui = id => document.getElementById(id);
let W = innerWidth, H = innerHeight, last = 0, elapsed = 0;
let started = false, won = false, touchActive = false, touchX = 0, touchY = 0;
const SCALE = 0.075;
const player = { x: 0, y: 0, angle: 0, horse: 100, coins: 0, speed: 155, hunger: 100, water: 100, health: 100, ammo: 0, gun: false };
let food = [], coins = [], rocks = [], trees = [], zombies = [], bullets = [], pulses = [];
let camp = { x: 0, y: 0 }, lastShot = 0;
const keys = {};
const mat = (color, roughness = 0.86, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
const materials = {
  ground: mat('#777b54'), earth: mat('#9a805b'), darkEarth: mat('#554e39'), green: mat('#435b3c'), pine: mat('#526849'), pine2: mat('#65784d'), wood: mat('#72503a'), bark: mat('#61452f'), cactus: mat('#557047'), stone: mat('#898879'), stoneLight: mat('#a39b82'), horse: mat('#765039'), horseDark: mat('#3e3029'), mane: mat('#34271f'), cream: mat('#e7ddc4'), leather: mat('#6b3d2d'), saddle: mat('#a45a38'), gold: mat('#e8b84d', .28, { metalness: .62 }), water: mat('#5f9caa', .24, { metalness: .12 }), zombie: mat('#77815a'), zombieDark: mat('#51483b'), shirt: mat('#59634c'), trousers: mat('#524b40'), tent: mat('#d4c29a'), tentRed: mat('#8e4934'), steel: mat('#46423b', .32, { metalness: .68 })
};
const groundHeight = (x, z) => 0.12 * Math.sin(x * .095) * Math.cos(z * .075) + 0.07 * Math.sin((x + z) * .17);
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
function world(x, y, lift = 0) { const p = v3((x - W / 2) * SCALE, 0, (y - H / 2) * SCALE); p.y = groundHeight(p.x, p.z) + lift; return p; }
function makeMesh(geometry, material, parent, x = 0, y = 0, z = 0, shadows = true) {
  const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); mesh.castShadow = shadows; mesh.receiveShadow = true; parent.add(mesh); return mesh;
}
function box(parent, x, y, z, sx, sy, sz, material, bevel = false) {
  const geometry = bevel ? new THREE.BoxGeometry(sx, sy, sz, 1, 1, 1) : new THREE.BoxGeometry(sx, sy, sz);
  return makeMesh(geometry, material, parent, x, y, z);
}
function ellipsoid(parent, x, y, z, sx, sy, sz, material, segments = 16) {
  const mesh = makeMesh(new THREE.SphereGeometry(1, segments, Math.max(8, segments >> 1)), material, parent, x, y, z);
  mesh.scale.set(sx, sy, sz); return mesh;
}
function cylinder(parent, x, y, z, rt, rb, h, material, seg = 10) {
  return makeMesh(new THREE.CylinderGeometry(rt, rb, h, seg), material, parent, x, y, z);
}
function seeded(n) { const x = Math.sin(n * 999) * 10000; return x - Math.floor(x); }

// A broad, softly undulating terrain with warm vertex variation.
function buildTerrain() {
  const size = 300, divisions = 150;
  const geo = new THREE.PlaneGeometry(size, size, divisions, divisions);
  geo.rotateX(-Math.PI / 2);
  const positions = geo.attributes.position, colors = [];
  const c1 = new THREE.Color('#71774f'), c2 = new THREE.Color('#92835c'), c3 = new THREE.Color('#64704c');
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), z = positions.getZ(i);
    positions.setY(i, groundHeight(x, z));
    const n = Math.sin(x * .19 + z * .12) * Math.cos(z * .16) * .5 + .5;
    const c = c1.clone().lerp(c2, n * .28).lerp(c3, Math.max(0, Math.sin(x * .045 - z * .08)) * .14);
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  const ground = makeMesh(geo, terrainMat, scene, 0, -.08, 0, false); ground.receiveShadow = true;
  // Low mesas soften the horizon and make the trail feel like open country.
  for (let i = 0; i < 15; i++) {
    const a = i * Math.PI * 2 / 15, dist = 94 + seeded(i + 77) * 32;
    const hill = makeMesh(new THREE.ConeGeometry(15 + seeded(i + 90) * 15, 15 + seeded(i + 43) * 14, 7), mat(i % 2 ? '#857a5c' : '#777557'), scene, Math.cos(a) * dist, 5, Math.sin(a) * dist, false);
    hill.scale.z = 1.6; hill.rotation.y = seeded(i + 55) * Math.PI;
  }
}
buildTerrain();

function makePine(scale = 1) {
  const g = new THREE.Group();
  cylinder(g, 0, .8, 0, .16, .23, 1.7, materials.wood, 7);
  for (let i = 0; i < 3; i++) {
    const cone = makeMesh(new THREE.ConeGeometry(1.12 - i * .17, 1.85, 8), i === 1 ? materials.pine2 : materials.pine, g, 0, 1.5 + i * .82, 0);
    cone.scale.set(1, 1, .9);
  }
  g.scale.setScalar(scale); return g;
}
function makeCactus(scale = 1) {
  const g = new THREE.Group();
  cylinder(g, 0, 1.05, 0, .29, .34, 2.1, materials.cactus, 9);
  cylinder(g, -.45, .95, 0, .16, .17, .9, materials.cactus, 8).rotation.z = Math.PI / 2;
  cylinder(g, -.67, 1.27, 0, .16, .17, .68, materials.cactus, 8);
  cylinder(g, .43, 1.48, 0, .15, .17, .78, materials.cactus, 8).rotation.z = Math.PI / 2;
  cylinder(g, .62, 1.72, 0, .15, .16, .58, materials.cactus, 8);
  g.scale.setScalar(scale); return g;
}
function makeRock(scale = 1) {
  const g = new THREE.Group();
  const geo = new THREE.DodecahedronGeometry(1, 0);
  const mesh = makeMesh(geo, materials.stone, g, 0, .38, 0);
  mesh.scale.set(1.1, .62, .82); mesh.rotation.set(.2, seeded(scale * 31) * 2, .1);
  const chip = makeMesh(new THREE.DodecahedronGeometry(.48, 0), materials.stoneLight, g, .42, .25, .25);
  chip.scale.set(1, .7, .8); return g;
}
function makeHorseRider() {
  const root = new THREE.Group();
  const horse = new THREE.Group(); root.add(horse);
  ellipsoid(horse, 0, 1.22, -.06, .63, .57, 1.12, materials.horse, 24);
  ellipsoid(horse, 0, 1.3, -.25, .65, .59, .68, materials.horse, 20);
  const chest = ellipsoid(horse, 0, 1.35, .67, .42, .52, .45, materials.horse, 20); chest.rotation.x = -.12;
  const neck = ellipsoid(horse, 0, 1.78, .78, .31, .67, .34, materials.horse, 20); neck.rotation.x = -.37;
  ellipsoid(horse, 0, 2.22, 1.03, .34, .34, .48, materials.horse, 20);
  ellipsoid(horse, 0, 2.04, 1.39, .29, .25, .3, materials.horseDark, 16);
  for (const side of [-1, 1]) {
    const ear = ellipsoid(horse, side * .2, 2.52, .95, .105, .31, .11, materials.horse, 12); ear.rotation.z = side * -.18;
    ellipsoid(horse, side * .3, 2.29, 1.2, .045, .045, .035, mat('#201c18', .2), 10);
  }
  const mane = ellipsoid(horse, 0, 2.12, .66, .23, .38, .65, materials.mane, 14); mane.rotation.x = -.38;
  const tail = ellipsoid(horse, 0, 1.1, -1.22, .13, .15, .55, materials.mane, 12); tail.rotation.x = -.48;
  // Saddle, blanket, girth and stirrups.
  ellipsoid(horse, 0, 1.78, -.15, .5, .2, .5, materials.leather, 18);
  ellipsoid(horse, 0, 1.66, -.17, .55, .12, .58, materials.saddle, 16);
  box(horse, 0, 1.55, -.13, .86, .08, .92, mat('#bd9862'));
  const legs = [];
  for (const side of [-1, 1]) for (const front of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(side * .38, 1.12, front * .7);
    const limb = cylinder(pivot, 0, -.42, 0, .105, .15, .9, materials.horse, 9); limb.rotation.x = -.06;
    cylinder(pivot, 0, -.82, .06, .12, .11, .22, materials.horseDark, 8);
    horse.add(pivot); legs.push(pivot);
  }
  const rider = new THREE.Group(); rider.position.set(0, 1.88, -.2); horse.add(rider);
  ellipsoid(rider, 0, .36, -.02, .33, .48, .3, mat('#9f4934'), 16);
  ellipsoid(rider, 0, .83, .04, .25, .27, .25, mat('#c38d67'), 16);
  ellipsoid(rider, 0, .82, .25, .16, .1, .06, mat('#d9aa83'), 12);
  // Hat brim and crown give the rider a clear cowboy silhouette.
  const brim = cylinder(rider, 0, 1.12, .04, .43, .43, .08, mat('#4b3428'), 16);
  cylinder(rider, 0, 1.25, .04, .24, .26, .24, mat('#61452f'), 12);
  const hatTop = ellipsoid(rider, 0, 1.4, .04, .25, .08, .27, mat('#61452f'), 12);
  box(rider, 0, .51, -.25, .42, .12, .42, materials.leather);
  for (const side of [-1, 1]) {
    const arm = cylinder(rider, side * .29, .42, .15, .09, .11, .46, mat('#9f4934'), 9); arm.rotation.z = side * -.35;
    const boot = ellipsoid(rider, side * .43, -.05, .08, .14, .12, .31, materials.horseDark, 12); boot.rotation.x = .2;
    box(horse, side * .52, 1.26, -.04, .07, .48, .1, materials.steel);
  }
  const gun = box(rider, .3, .42, .45, .08, .08, .52, materials.steel);
  gun.rotation.x = -.12;
  root.userData = { horse, rider, legs, gun, tail };
  return root;
}
const riderModel = makeHorseRider(); scene.add(riderModel);

function makeZombie() {
  const g = new THREE.Group();
  ellipsoid(g, 0, 1.48, 0, .35, .38, .3, materials.zombie, 16);
  ellipsoid(g, 0, .91, -.04, .43, .58, .27, materials.zombieDark, 16);
  box(g, 0, .95, .08, .6, .5, .16, materials.shirt);
  ellipsoid(g, 0, 1.02, .29, .13, .12, .035, mat('#bba56e'), 10);
  for (const side of [-1, 1]) {
    const arm = cylinder(g, side * .48, 1.05, .18, .11, .13, .75, materials.zombie, 10); arm.rotation.z = side * .28;
    ellipsoid(g, side * .5, .64, .22, .12, .14, .13, materials.zombie, 10);
    const leg = cylinder(g, side * .17, .33, 0, .13, .16, .63, materials.trousers, 9);
    ellipsoid(g, side * .17, .04, .1, .15, .1, .25, materials.horseDark, 10);
    ellipsoid(g, side * .13, 1.51, .28, .045, .055, .035, mat('#d4c176', .3, { emissive: '#483212', emissiveIntensity: .15 }), 8);
  }
  return g;
}

const worldRoot = new THREE.Group(); scene.add(worldRoot);
const actorRoot = new THREE.Group(); scene.add(actorRoot);
function makeFood(type) {
  const g = new THREE.Group();
  if (type === 'agua') {
    cylinder(g, 0, .28, 0, .18, .22, .52, materials.water, 12);
    cylinder(g, 0, .59, 0, .1, .12, .12, mat('#d4c6a0'), 10);
    cylinder(g, 0, .67, 0, .06, .07, .07, materials.leather, 10);
  } else {
    ellipsoid(g, 0, .17, 0, .42, .17, .25, mat('#b98c52'), 14);
    for (let i = -1; i <= 1; i++) ellipsoid(g, i * .2, .25, .02, .055, .025, .12, mat('#e3c484'), 8);
  }
  return g;
}
function makeCamp() {
  const g = new THREE.Group();
  // Canvas A-frame tent, poles, blanket and a warm little campfire.
  const roofA = box(g, -.38, .65, 0, 1.12, .06, 1.35, materials.tent); roofA.rotation.z = -.66;
  const roofB = box(g, .38, .65, 0, 1.12, .06, 1.35, materials.tentRed); roofB.rotation.z = .66;
  for (const z of [-.66, .66]) {
    cylinder(g, 0, .61, z, .035, .035, 1.18, materials.wood, 7);
    const pole = cylinder(g, 0, .63, z, .025, .025, 1.48, materials.wood, 7); pole.rotation.z = Math.PI / 2;
  }
  box(g, 0, .08, 0, 1.8, .08, 1.75, mat('#9a805b'));
  for (let i = 0; i < 3; i++) {
    const log = cylinder(g, (i - 1) * .16, .12, .95, .08, .08, .8, materials.wood, 7); log.rotation.x = Math.PI / 2;
    log.rotation.z = i % 2 ? .18 : -.18;
  }
  const flame = new THREE.Group();
  const core = makeMesh(new THREE.ConeGeometry(.2, .62, 7), new THREE.MeshStandardMaterial({ color: '#ff9c3d', emissive: '#e35a1a', emissiveIntensity: 1.5, roughness: .45 }), flame, 0, .38, .95);
  const tip = makeMesh(new THREE.ConeGeometry(.11, .43, 7), new THREE.MeshStandardMaterial({ color: '#ffe383', emissive: '#ff9d2e', emissiveIntensity: 1.6 }), flame, 0, .63, .95);
  g.add(flame); g.userData.flame = flame;
  const fireLight = new THREE.PointLight('#ff9b45', 2.5, 9); fireLight.position.set(0, 1, .95); g.add(fireLight);
  return g;
}
function signTexture(label) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 192;
  const x = c.getContext('2d'); x.fillStyle = '#4e3829'; x.fillRect(0, 0, 512, 192);
  x.fillStyle = '#cdaa6e'; x.fillRect(10, 10, 492, 172); x.fillStyle = '#422d22';
  x.font = 'bold 76px Georgia'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(label, 256, 96);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function makeShop() {
  const g = new THREE.Group();
  box(g, 0, .65, 0, 2.6, 1.3, 1.7, mat('#8a6845'));
  box(g, 0, 1.46, 0, 3.15, .16, 2.25, mat('#60412d'));
  const roof = makeMesh(new THREE.ConeGeometry(2.05, 1.1, 4), mat('#6c4932'), g, 0, 2.05, 0); roof.rotation.y = Math.PI / 4; roof.scale.z = .72;
  box(g, 0, .62, .9, 1.1, .8, .08, mat('#44352b'));
  const sign = makeMesh(new THREE.PlaneGeometry(1.55, .54), new THREE.MeshStandardMaterial({ map: signTexture('TIENDA'), roughness: .9 }), g, 0, 1.57, 1.16);
  return g;
}
const campModel = makeCamp(); worldRoot.add(campModel);
const shopModel = makeShop(); worldRoot.add(shopModel);

function generate() {
  W = innerWidth; H = innerHeight;
  player.x = W * .5; player.y = H * .58; player.angle = 0;
  camp = { x: W * .5, y: H * .58 };
  food = []; coins = []; rocks = []; trees = []; zombies = []; bullets = []; pulses = [];
  worldRoot.clear(); worldRoot.add(campModel, shopModel); actorRoot.clear(); actorRoot.add(riderModel);
  const campPos = world(camp.x, camp.y); campModel.position.copy(campPos); shopModel.position.copy(world(camp.x + 76, camp.y - 30)); shopModel.rotation.y = -.18;
  for (let i = 0; i < 12; i++) {
    const a = i * 2.399, r = 160 + seeded(i + 1) * Math.min(W, H) * .35;
    const item = { x: W * .5 + Math.cos(a) * r, y: H * .5 + Math.sin(a) * r * .62, t: seeded(i) * 6, taken: false };
    item.mesh = new THREE.Group();
    const coin = cylinder(item.mesh, 0, 0, 0, .34, .34, .1, materials.gold, 20); coin.rotation.x = Math.PI / 2;
    const rim = cylinder(item.mesh, 0, 0, 0, .25, .25, .115, mat('#f6d778', .25, { metalness: .52 }), 20); rim.rotation.x = Math.PI / 2;
    item.mesh.add(makeMesh(new THREE.TorusGeometry(.18, .025, 6, 14), mat('#fff0b2', .3, { metalness: .4 }), item.mesh, 0, 0, .07));
    item.mesh.position.copy(world(item.x, item.y, .48)); worldRoot.add(item.mesh); coins.push(item);
  }
  for (let i = 0; i < 9; i++) {
    const item = { x: 100 + seeded(i + 40) * Math.max(W - 200, 200), y: 100 + seeded(i + 70) * Math.max(H - 180, 200), taken: false, type: seeded(i) > .5 ? 'comida' : 'agua' };
    item.mesh = makeFood(item.type); item.mesh.position.copy(world(item.x, item.y)); worldRoot.add(item.mesh); food.push(item);
  }
  for (let i = 0; i < 8; i++) {
    const z = { x: 100 + seeded(i + 120) * Math.max(W - 200, 200), y: 100 + seeded(i + 220) * Math.max(H - 180, 200), health: 2, hit: 0, mesh: makeZombie() };
    z.mesh.position.copy(world(z.x, z.y)); worldRoot.add(z.mesh); zombies.push(z);
  }
  for (let i = 0; i < 44; i++) {
    const x = seeded(i + 300) * W, y = seeded(i + 500) * H;
    if (Math.hypot(x - player.x, y - player.y) <= 100) continue;
    const s = .75 + seeded(i) * .8, type = seeded(i + 800) > .72 ? 'cactus' : 'pine';
    const mesh = type === 'cactus' ? makeCactus(s) : makePine(s);
    mesh.position.copy(world(x, y)); mesh.rotation.y = seeded(i + 6) * Math.PI * 2; worldRoot.add(mesh); trees.push({ x, y, mesh });
  }
  for (let i = 0; i < 26; i++) {
    const x = seeded(i + 900) * W, y = seeded(i + 1000) * H;
    if (Math.hypot(x - player.x, y - player.y) <= 90) continue;
    const s = .5 + seeded(i) * 1.1, mesh = makeRock(s); mesh.scale.setScalar(s);
    mesh.position.copy(world(x, y)); mesh.rotation.y = seeded(i + 12) * 6; worldRoot.add(mesh); rocks.push({ x, y, mesh });
  }
  // A faint dirt track passes the camp and winds through the scrub.
  const pts = [world(-100, H * .76, .05), world(W * .2, H * .71, .05), world(W * .48, H * .79, .05), world(W * .78, H * .67, .05), world(W + 100, H * .72, .05)];
  const road = makeMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, .68, 7, false), mat('#887555'), worldRoot, 0, 0, 0, false); road.receiveShadow = false;
}
generate();

const style = document.createElement('style');
style.textContent = `#game{isolation:isolate}#canvas{position:absolute;inset:0;touch-action:none}#hud,#needs,#quest,#help,#joystick,#action,#camp,#shop,#overlay{z-index:2}.floatText{position:absolute;z-index:3;transform:translate(-50%,-50%);font:900 14px Arial,sans-serif;text-shadow:0 2px 5px #000;color:#fff;white-space:nowrap;pointer-events:none;transition:opacity .08s}`;
document.head.appendChild(style);
function pulse(x, y, color, text) {
  const el = document.createElement('div'); el.className = 'floatText'; el.textContent = text; el.style.color = color;
  ui('game').appendChild(el); pulses.push({ x, y, el, a: 1, lift: 0 });
}
function action() {
  if (!started || won) return;
  for (const f of food) if (!f.taken && Math.hypot(f.x - player.x, f.y - player.y) < 48) {
    f.taken = true; f.mesh.visible = false;
    if (f.type === 'agua') { player.water = Math.min(100, player.water + 35); pulse(f.x, f.y, '#9ce8ff', 'AGUA'); }
    else { player.hunger = Math.min(100, player.hunger + 32); player.horse = Math.min(100, player.horse + 28); pulse(f.x, f.y, '#d8ef85', 'COMIDA'); }
  }
  for (const c of coins) if (!c.taken && Math.hypot(c.x - player.x, c.y - player.y) < 42) {
    c.taken = true; c.mesh.visible = false; player.coins++; pulse(c.x, c.y, '#ffdc70', '+1 MONEDA');
  }
  if (Math.hypot(player.x - camp.x, player.y - camp.y) < 118) ui('shop').style.display = 'block';
  checkWin();
}
function shoot() {
  if (!started || won || !player.gun || elapsed - lastShot < .25) return;
  lastShot = elapsed;
  if (player.ammo <= 0) { pulse(player.x, player.y, '#f4e4bc', 'SIN MUNICIÓN'); return; }
  player.ammo--;
  const dx = Math.cos(player.angle), dy = Math.sin(player.angle);
  const b = { x: player.x + dx * 28, y: player.y + dy * 28, vx: dx * 420, vy: dy * 420, life: 1.15, mesh: makeMesh(new THREE.SphereGeometry(.105, 8, 6), mat('#ffd56a', .28, { emissive: '#ff9c27', emissiveIntensity: .8 }), worldRoot) };
  b.mesh.position.copy(world(b.x, b.y, .95)); bullets.push(b);
  pulse(player.x + dx * 32, player.y + dy * 32, '#ffc05c', '¡PUM!');
}
function campAction() {
  if (!started || won) return;
  if (Math.hypot(player.x - camp.x, player.y - camp.y) > 75) { pulse(player.x, player.y, '#f4e4bc', 'ACAMPA CERCA'); return; }
  player.horse = Math.min(100, player.horse + 45); player.health = Math.min(100, player.health + 25);
  player.hunger = Math.min(100, player.hunger + 18); player.water = Math.min(100, player.water + 12);
  pulse(camp.x, camp.y, '#b9e4a1', 'DESCANSO');
}
function checkWin() {
  if (player.coins < 12 || won) return;
  won = true; ui('title').innerHTML = '¡Viaje completo!';
  ui('message').innerHTML = `Encontraste las 12 monedas y tu caballo llegó con ${Math.ceil(player.horse)} de energía. El monte te recuerda.`;
  ui('start').textContent = 'VIAJAR DE NUEVO'; ui('overlay').style.display = 'grid';
}
function gameOver() {
  won = true; ui('title').textContent = 'Fin del viaje';
  ui('message').textContent = 'Descansa en el campamento y recupera comida y agua antes de seguir buscando monedas.';
  ui('start').textContent = 'VOLVER A INTENTAR'; ui('overlay').style.display = 'grid';
}
function updateCamera(dt) {
  const pos = world(player.x, player.y, 0), yaw = Math.PI / 2 - player.angle;
  riderModel.position.copy(pos); riderModel.rotation.y = yaw;
  const desired = pos.clone().add(v3(-Math.sin(yaw) * 10.5, 7.2, -Math.cos(yaw) * 10.5));
  camera.position.lerp(desired, 1 - Math.exp(-dt * 3.2));
  camera.lookAt(pos.x, pos.y + 1.65, pos.z);
  riderModel.userData.gun.visible = player.gun;
}
function updateHUD() {
  ui('coinCount').textContent = `${player.coins} monedas`;
  ui('coinBar').style.width = `${Math.min(100, player.coins / 12 * 100)}%`;
  ui('horseBar').style.width = `${Math.max(0, player.horse)}%`;
  ui('questCoins').textContent = player.coins;
  ui('foodBar').style.width = `${player.hunger}%`; ui('waterBar').style.width = `${player.water}%`;
  ui('healthBar').style.width = `${player.health}%`;
  ui('shopAmmo').textContent = `Munición: ${player.ammo}${player.gun ? ' · Revólver' : ''}`;
}
function onResize() {
  W = innerWidth; H = innerHeight; camera.aspect = W / H; camera.updateProjectionMatrix();
  renderer.setSize(W, H, false);
}
addEventListener('resize', onResize); onResize();

function loop(time) {
  const dt = Math.min((time - last) / 1000 || 0, .04); last = time; elapsed += dt;
  if (started && !won) {
    let dx = 0, dy = 0;
    if (keys.w || keys.arrowup) dy--;
    if (keys.s || keys.arrowdown) dy++;
    if (keys.a || keys.arrowleft) dx--;
    if (keys.d || keys.arrowright) dx++;
    if (touchActive) { dx = touchX; dy = touchY; }
    const len = Math.hypot(dx, dy); if (len > 1) { dx /= len; dy /= len; }
    if (dx || dy) {
      player.x += dx * player.speed * dt; player.y += dy * player.speed * dt;
      player.angle = Math.atan2(dy, dx); player.horse -= dt * .85;
    }
    player.x = Math.max(22, Math.min(W - 22, player.x)); player.y = Math.max(55, Math.min(H - 20, player.y));
    player.hunger = Math.max(0, player.hunger - dt * .55); player.water = Math.max(0, player.water - dt * .75);
    if (player.hunger <= 0 || player.water <= 0) player.health = Math.max(0, player.health - dt * 2);
    for (const z of zombies) {
      if (z.health <= 0) continue;
      const dxz = player.x - z.x, dyz = player.y - z.y, dist = Math.hypot(dxz, dyz), a = Math.atan2(dyz, dxz);
      if (dist > 28) { z.x += Math.cos(a) * 25 * dt; z.y += Math.sin(a) * 25 * dt; }
      else { z.hit += dt; if (z.hit > .8) { z.hit = 0; player.health = Math.max(0, player.health - 8); pulse(player.x, player.y, '#ff9581', '-8 VIDA'); } }
      z.mesh.position.copy(world(z.x, z.y)); z.mesh.rotation.y = Math.PI / 2 - a;
      z.mesh.position.y += Math.sin(elapsed * 3 + z.x) * .035;
    }
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i]; b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      b.mesh.position.copy(world(b.x, b.y, .95));
      let hit = false;
      for (const z of zombies) if (z.health > 0 && Math.hypot(b.x - z.x, b.y - z.y) < 25) {
        z.health--; hit = true;
        if (z.health <= 0) { z.mesh.visible = false; player.coins += 2; pulse(z.x, z.y, '#ffdb70', 'ZOMBIE +2'); }
        break;
      }
      if (hit || b.life <= 0) { worldRoot.remove(b.mesh); bullets.splice(i, 1); }
    }
    if (player.horse <= 0 || player.health <= 0) gameOver();
  }
  riderModel.position.copy(world(player.x, player.y));
  const { horse, legs, tail } = riderModel.userData;
  horse.position.y = Math.sin(elapsed * 8) * (started && !won ? .045 : .012);
  for (let i = 0; i < legs.length; i++) legs[i].rotation.x = started && !won ? Math.sin(elapsed * 10 + (i % 2) * Math.PI) * .27 : 0;
  tail.rotation.z = Math.sin(elapsed * 2.4) * .12;
  campModel.userData.flame.scale.y = .85 + Math.sin(elapsed * 13) * .14;
  for (const c of coins) if (!c.taken) { c.mesh.rotation.y = elapsed * .8 + c.t; c.mesh.position.y = world(c.x, c.y, .48 + Math.sin(elapsed * 2.1 + c.t) * .12).y; }
  for (const f of food) if (!f.taken) f.mesh.rotation.y = Math.sin(elapsed * 1.3 + f.x) * .12;
  for (let i = pulses.length - 1; i >= 0; i--) {
    const p = pulses[i]; p.a -= dt * .75; p.lift += dt * 18;
    const screen = world(p.x, p.y, 2 + p.lift).project(camera);
    p.el.style.left = `${(screen.x * .5 + .5) * W}px`; p.el.style.top = `${(-screen.y * .5 + .5) * H}px`; p.el.style.opacity = p.a;
    if (p.a <= 0) { p.el.remove(); pulses.splice(i, 1); }
  }
  updateCamera(dt); updateHUD(); renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

function startGame() {
  Object.assign(player, { horse: 100, hunger: 100, water: 100, health: 100, coins: 0, ammo: 0, gun: false });
  won = false;
  lastShot = 0;
  for (const pulseText of pulses) pulseText.el.remove();
  pulses = [];
  generate();
  started = true;
  ui('title').innerHTML = 'Rumbo a las<br>Tierras Doradas';
  ui('message').textContent = 'Guía a tu vaquero por el monte, recoge las monedas perdidas y encuentra comida para tu caballo antes de que se agote su energía.';
  ui('start').textContent = 'INICIAR VIAJE';
  ui('overlay').style.display = 'none';
  ui('shop').style.display = 'none';
  ui('camp').style.display = 'block';
}

ui('start').addEventListener('click', startGame);
ui('action').addEventListener('pointerdown', event => {
  event.preventDefault();
  action();
});
ui('camp').addEventListener('pointerdown', event => {
  event.preventDefault();
  campAction();
});
ui('buyAmmo').addEventListener('click', () => {
  if (player.coins >= 3) {
    player.coins -= 3;
    player.ammo += 6;
    pulse(player.x, player.y, '#ffdc70', '+6 BALAS');
  }
});
ui('buyGun').addEventListener('click', () => {
  if (!player.gun && player.coins >= 8) {
    player.coins -= 8;
    player.gun = true;
    player.ammo += 6;
    pulse(player.x, player.y, '#ffdc70', 'REVÓLVER');
  }
});
ui('closeShop').addEventListener('click', () => { ui('shop').style.display = 'none'; });

addEventListener('keydown', event => {
  const key = event.key.toLowerCase();
  keys[key] = true;
  if (key === 'p') action();
  if (event.code === 'Space') { event.preventDefault(); shoot(); }
});
addEventListener('keyup', event => { keys[event.key.toLowerCase()] = false; });
addEventListener('blur', () => { for (const key of Object.keys(keys)) keys[key] = false; });

const joy = ui('joystick'), stick = ui('stick');
function moveStick(event) {
  const rect = joy.getBoundingClientRect();
  const x = event.clientX - rect.left - rect.width / 2;
  const y = event.clientY - rect.top - rect.height / 2;
  const length = Math.hypot(x, y), limit = 38;
  const scale = length > limit ? limit / length : 1;
  touchX = x * scale / limit;
  touchY = y * scale / limit;
  stick.style.transform = `translate(${x * scale}px,${y * scale}px)`;
}
function releaseStick() {
  touchActive = false;
  touchX = 0;
  touchY = 0;
  stick.style.transform = 'translate(0,0)';
}
joy.addEventListener('pointerdown', event => {
  touchActive = true;
  joy.setPointerCapture(event.pointerId);
  moveStick(event);
});
joy.addEventListener('pointermove', event => { if (touchActive) moveStick(event); });
joy.addEventListener('pointerup', releaseStick);
joy.addEventListener('pointercancel', releaseStick);

requestAnimationFrame(loop);
