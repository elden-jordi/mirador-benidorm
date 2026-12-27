// The hero: Benidorm bay in 3D. Two beaches of towers, the old town headland,
// the Sierra Helada, the island, and our tower. Four times of day.
// World: x = east, -z = inland (north), +z = out to sea. 1 unit is about 10 m.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { rand, facadeTexture, lerpColor } from "./kit";

export type Sky = "morning" | "noon" | "sunset" | "night";

type Look = {
  top: string; horizon: string; sun: string; sunPower: number; elev: number; azim: number;
  hemiSky: string; hemiGround: string; hemi: number; glow: number; deep: string; shallow: string; land: string;
};

const LOOKS: Record<Sky, Look> = {
  morning: { top: "#7fb2e8", horizon: "#ffe3c4", sun: "#ffd7a1", sunPower: 2.2, elev: 0.25, azim: 1.25, hemiSky: "#cfe2ff", hemiGround: "#b59c7a", hemi: 1.1, glow: 0.05, deep: "#1b4aa8", shallow: "#3f7fc9", land: "#e9dcc4" },
  noon: { top: "#2f73d6", horizon: "#bfe0ff", sun: "#ffffff", sunPower: 2.8, elev: 1.05, azim: 0.2, hemiSky: "#dbeaff", hemiGround: "#c7b28c", hemi: 1.3, glow: 0, deep: "#0f3fa8", shallow: "#1f8fc9", land: "#efe4cf" },
  sunset: { top: "#2a3f8f", horizon: "#ff9a6b", sun: "#ff8a4c", sunPower: 2.4, elev: 0.1, azim: -1.15, hemiSky: "#ffb39a", hemiGround: "#5a4a6a", hemi: 0.9, glow: 0.45, deep: "#182c7c", shallow: "#2a4fae", land: "#e3c2a6" },
  night: { top: "#050b26", horizon: "#1c2b66", sun: "#9fb4ff", sunPower: 0.35, elev: 0.6, azim: -0.4, hemiSky: "#3a4c8f", hemiGround: "#0e1a3d", hemi: 0.35, glow: 1, deep: "#061238", shallow: "#0f2266", land: "#4a5578" },
};

// Coastline, in the same coordinates as the drawn map (0..800 x 0..520).
const COAST: [number, number][] = [
  [-200, 312], [0, 312], [30, 316], [60, 300], [100, 282], [150, 274], [200, 284], [260, 300], [300, 318], [330, 326], [340, 336],
  [360, 340], [378, 330], [400, 312], [430, 292], [470, 290], [540, 298], [600, 296], [640, 286], [664, 300], [694, 326],
  [732, 352], [760, 392], [800, 420], [1000, 480],
];
const mx = (x: number) => (x - 400) * 0.5;
const mz = (y: number) => (y - 300) * 0.5;

export function createBay(canvas: HTMLCanvasElement, opts: { motion: boolean; onHotel?: () => void }) {
  const small = Math.min(canvas.clientWidth, canvas.clientHeight) < 600;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small || devicePixelRatio < 2, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.75 : 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog("#ffffff", 220, 620);

  const portrait = canvas.clientWidth < canvas.clientHeight * 1.1;
  const camera = new THREE.PerspectiveCamera(small ? 50 : 38, 1, 1, 2000);
  // phones: closer, aimed at our end of Levante; wide screens: the whole bay
  if (portrait) camera.position.set(40, 26, 125);
  else camera.position.set(-30, 34, 185);

  // ---------- sky ----------
  const skyUniforms = { uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() } };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms,
      vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: "uniform vec3 uTop; uniform vec3 uHorizon; varying vec3 vP; void main(){ float h = clamp(normalize(vP).y * 2.2, 0.0, 1.0); gl_FragColor = vec4(mix(uHorizon, uTop, pow(h, 0.7)), 1.0); }",
    }),
  );
  scene.add(sky);

  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(26, 32), new THREE.MeshBasicMaterial({ color: "#fff", fog: false, transparent: true }));
  scene.add(sunDisc);

  // ---------- lights ----------
  const hemi = new THREE.HemisphereLight("#fff", "#888", 1);
  const sun = new THREE.DirectionalLight("#fff", 2);
  scene.add(hemi, sun, sun.target);

  // ---------- sea ----------
  const seaUniforms = {
    uTime: { value: 0 }, uDeep: { value: new THREE.Color() }, uShallow: { value: new THREE.Color() },
    uSky: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3() },
    uFog: { value: new THREE.Color() },
  };
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(2400, 1400, 1, 1).rotateX(-Math.PI / 2).translate(0, 0, 500),
    new THREE.ShaderMaterial({
      uniforms: seaUniforms,
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSky; uniform vec3 uSun; uniform vec3 uSunDir; uniform vec3 uFog;
        varying vec3 vW;
        void main(){
          vec2 p = vW.xz;
          float t = uTime;
          vec2 g = vec2(0.0);
          g += vec2(cos(p.x*0.21 + p.y*0.13 + t*1.1), cos(p.y*0.17 - p.x*0.11 + t*0.9)) * 0.04;
          g += vec2(cos(p.x*0.53 - p.y*0.31 + t*1.7), cos(p.y*0.61 + p.x*0.2 - t*1.3)) * 0.035;
          g += vec2(cos(p.x*1.31 + p.y*0.9 + t*2.3), cos(p.y*1.7 - t*2.1)) * 0.018;
          vec3 n = normalize(vec3(g.x, 1.0, g.y));
          vec3 v = normalize(cameraPosition - vW);
          float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
          float shore = smoothstep(80.0, 0.0, vW.z);
          vec3 water = mix(uDeep, uShallow, shore * 0.55 + 0.15);
          vec3 col = mix(water, uSky, fres * 0.6);
          vec3 r = reflect(-v, n);
          float spec = pow(max(dot(r, uSunDir), 0.0), 220.0) * 3.0 + pow(max(dot(r, uSunDir), 0.0), 18.0) * 0.18;
          col += uSun * spec;
          float d = length(vW - cameraPosition);
          col = mix(col, uFog, smoothstep(220.0, 640.0, d));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  scene.add(sea);

  // ---------- land ----------
  const shape = new THREE.Shape();
  shape.moveTo(mx(-200), -mz(-600));
  for (const [x, y] of COAST) shape.lineTo(mx(x), -mz(y));
  shape.lineTo(mx(1000), -mz(-600));
  shape.closePath();
  const landMat = new THREE.MeshLambertMaterial({ color: "#efe4cf" });
  const land = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 1.2, bevelEnabled: false }).rotateX(-Math.PI / 2), landMat);
  land.position.y = -0.6;
  scene.add(land);

  // the beaches: a pale strip at the waterline
  const sandMat = new THREE.MeshLambertMaterial({ color: "#f6e2b0" });
  const beach = (from: number, to: number) => {
    const pts = COAST.filter(([x]) => x >= from && x <= to).map(([x, y]) => new THREE.Vector3(mx(x), 0.65, mz(y) - 1.6));
    const curve = new THREE.CatmullRomCurve3(pts);
    const g = new THREE.TubeGeometry(curve, 60, 2.2, 4, false);
    g.scale(1, 0.12, 1);
    const m = new THREE.Mesh(g, sandMat);
    scene.add(m);
  };
  beach(60, 330);
  beach(400, 640);

  // hills behind town and the Sierra Helada, as one low-poly terrain.
  // Heights come from a smooth formula, so the surface has no gaps or shards.
  const hillMat = new THREE.MeshLambertMaterial({ color: "#b9b48f", flatShading: true });
  const terrainGeo = new THREE.PlaneGeometry(1000, 460, small ? 70 : 110, small ? 32 : 48).rotateX(-Math.PI / 2);
  terrainGeo.translate(0, 0, -150);
  const tp = terrainGeo.attributes.position as THREE.BufferAttribute;
  const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i), z = tp.getZ(i);
    const inland = smooth(-70, -190, z);
    let h = inland * (22 + 16 * Math.sin(x * 0.018 + 1.3) + 9 * Math.sin(x * 0.047 + 0.4) + 5 * Math.sin(x * 0.11 + z * 0.06));
    // the Sierra Helada: a ridge running along the coast east of Levante
    const along = (x - 150) * 0.8 + (z - 10) * 0.6;
    const across = -(x - 150) * 0.6 + (z - 10) * 0.8;
    h += 46 * Math.exp(-(across * across) / 900) * smooth(-120, -40, along) * smooth(170, 60, along) * (0.85 + 0.15 * Math.sin(along * 0.12));
    // the town flats between
    tp.setY(i, h < 1.5 ? -3 : h);
  }
  terrainGeo.computeVertexNormals();
  scene.add(new THREE.Mesh(terrainGeo, hillMat));

  // the old town rock
  const rock = new THREE.Mesh(new THREE.CylinderGeometry(9, 13, 5, 9), new THREE.MeshLambertMaterial({ color: "#cdbb98", flatShading: true }));
  rock.scale.set(1.2, 1, 0.75);
  rock.position.set(mx(352), 2, mz(318));
  scene.add(rock);

  // old town: white houses and the blue dome
  const white = new THREE.MeshLambertMaterial({ color: "#fbfbf5" });
  const r0 = rand(11);
  const houseGeo = new THREE.BoxGeometry(1, 1, 1);
  const houses = new THREE.InstancedMesh(houseGeo, white, 60);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 60; i++) {
    const a = r0() * Math.PI * 2, d = Math.sqrt(r0()) * 9;
    const x = mx(352) + Math.cos(a) * d * 1.3, z = mz(316) + Math.sin(a) * d * 0.8 - 2;
    const h = 1.5 + r0() * 2;
    m4.compose(new THREE.Vector3(x, 3 + h / 2 - d * 0.18, z), new THREE.Quaternion(), new THREE.Vector3(1.6 + r0(), h, 1.6 + r0()));
    houses.setMatrixAt(i, m4);
  }
  scene.add(houses);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.8, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#2b6fd6", roughness: 0.3, metalness: 0.1 }));
  dome.position.set(mx(350), 7.4, mz(312));
  const nave = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3, 5), white);
  nave.position.set(mx(350), 5.9, mz(312) - 2);
  const belfry = new THREE.Mesh(new THREE.BoxGeometry(1.4, 6, 1.4), white);
  belfry.position.set(mx(350) + 2.2, 7.5, mz(312) - 3.5);
  scene.add(dome, nave, belfry);

  // the island: a wedge, like a ship
  const isl = new THREE.Shape();
  isl.moveTo(-14, 0); isl.lineTo(10, 0); isl.lineTo(4, 11); isl.closePath();
  const island = new THREE.Mesh(
    new THREE.ExtrudeGeometry(isl, { depth: 14, bevelEnabled: true, bevelSize: 2, bevelThickness: 2, bevelSegments: 1 }),
    new THREE.MeshLambertMaterial({ color: "#a89a7c", flatShading: true }),
  );
  island.rotation.y = -0.5;
  island.scale.setScalar(0.6);
  island.position.set(mx(460), -0.5, mz(470));
  scene.add(island);

  // ---------- towers ----------
  const facade = facadeTexture(false);
  const lit = facadeTexture(true);
  const towerMat = new THREE.MeshStandardMaterial({ map: facade, emissiveMap: lit, emissive: "#ffd28a", emissiveIntensity: 0, roughness: 0.8 });
  scaleUvByInstance(towerMat);

  type T = { x: number; z: number; w: number; d: number; h: number };
  const list: T[] = [];
  const rr = rand(42);
  const strip = (fromX: number, toX: number, count: number, tall: number) => {
    for (let i = 0; i < count; i++) {
      const x = fromX + rr() * (toX - fromX);
      const coastY = coastAt(x);
      const back = 6 + Math.pow(rr(), 1.3) * 60;
      const z = mz(coastY) - back - 5;
      const near = 1 - back / 66;
      const h = 3 + Math.pow(rr(), 1.6) * tall * (0.5 + near * 0.8);
      const w = 2.2 + rr() * 2;
      list.push({ x: mx(x), z, w, d: 2 + rr() * 1.6, h });
    }
  };
  strip(70, 320, small ? 70 : 110, 18);
  strip(410, 640, small ? 80 : 130, 21);
  strip(150, 600, small ? 40 : 70, 6); // low town further back

  const HOTEL = { x: mx(520), z: mz(248) };
  const keep = list.filter((t) => Math.hypot(t.x - HOTEL.x, t.z - HOTEL.z) > 5.5);
  const towers = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), towerMat, keep.length);
  const tint = ["#ffffff", "#f3efe6", "#e6eef7", "#f7e9d9", "#dfe6ee", "#fff6e6", "#e8e2f0"];
  const c = new THREE.Color();
  keep.forEach((t, i) => {
    m4.compose(new THREE.Vector3(t.x, 0.5, t.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (rr() - 0.5) * 0.25), new THREE.Vector3(t.w, t.h, t.d));
    towers.setMatrixAt(i, m4);
    towers.setColorAt(i, c.set(tint[Math.floor(rr() * tint.length)]));
  });
  scene.add(towers);

  // ---------- our tower ----------
  const hotelGroup = new THREE.Group();
  hotelGroup.position.set(HOTEL.x, 0.5, HOTEL.z);
  const hotelMat = new THREE.MeshStandardMaterial({ color: "#2a4fd0", map: facade, emissiveMap: lit, emissive: "#ffe0a8", emissiveIntensity: 0, roughness: 0.6 });
  const HW = 4.4, HD = 3.2, HH = 17;
  const body = new THREE.Mesh(new THREE.BoxGeometry(HW, HH, HD).translate(0, HH / 2, 0), hotelMat);
  fixUv(body.geometry, HW * 0.32, HH * 0.32);
  const crown = new THREE.Mesh(new THREE.BoxGeometry(HW + 0.3, 0.9, HD + 0.3), new THREE.MeshStandardMaterial({ color: "#c42760", emissive: "#c42760", emissiveIntensity: 0.2 }));
  crown.position.y = HH + 0.45;
  const pool = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 1.2), new THREE.MeshBasicMaterial({ color: "#5fd0ff" }));
  pool.position.set(0, HH + 0.96, 0.4);
  hotelGroup.add(body, crown, pool);
  const balMat = new THREE.MeshLambertMaterial({ color: "#ffb400" });
  for (let f = 1; f < 17; f++) {
    const bal = new THREE.Mesh(new THREE.BoxGeometry(HW + 0.2, 0.1, 0.5), balMat);
    bal.position.set(0, f, HD / 2 + 0.2);
    hotelGroup.add(bal);
  }
  scene.add(hotelGroup);

  // a marker that floats over our tower
  const marker = new THREE.Mesh(new THREE.OctahedronGeometry(1.6, 0), new THREE.MeshBasicMaterial({ color: "#ffb400", fog: false }));
  marker.scale.y = 1.5;
  marker.position.set(HOTEL.x, HH + 4.5, HOTEL.z);
  scene.add(marker);
  const beam = new THREE.PointLight("#ffcf6b", 0, 30, 1.5);
  beam.position.set(HOTEL.x, HH + 2, HOTEL.z + 3);
  scene.add(beam);

  // ---------- controls ----------
  const controls = new OrbitControls(camera, canvas);
  if (portrait) controls.target.set(48, 10, -22);
  else controls.target.set(12, 10, -20);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.minAzimuthAngle = -0.55;
  controls.maxAzimuthAngle = 0.55;
  controls.minPolarAngle = 1.05;
  controls.maxPolarAngle = 1.42;
  controls.rotateSpeed = 0.5;
  controls.keyPanSpeed = 0;
  controls.autoRotate = opts.motion;
  controls.autoRotateSpeed = 0.25;
  controls.listenToKeyEvents(canvas);
  controls.update();
  canvas.style.touchAction = "pan-y"; // let phones scroll the page with vertical swipes

  let userTouched = false;
  controls.addEventListener("start", () => { userTouched = true; controls.autoRotate = false; });
  controls.addEventListener("change", () => { if (!running) requestRender(); });
  // arrow keys on the canvas: turn left and right
  canvas.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    userTouched = true; controls.autoRotate = false;
    const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    sph.theta = THREE.MathUtils.clamp(sph.theta + (e.key === "ArrowLeft" ? -0.08 : 0.08), controls.minAzimuthAngle, controls.maxAzimuthAngle);
    camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sph));
    controls.update();
    requestRender();
  });

  // click our tower to jump to the rooms
  const ray = new THREE.Raycaster();
  let downAt = { x: 0, y: 0 };
  canvas.addEventListener("pointerdown", (e) => { downAt = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener("pointerup", (e) => {
    if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 6) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    if (ray.intersectObjects([...hotelGroup.children, marker]).length) opts.onHotel?.();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (e.buttons) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    canvas.style.cursor = ray.intersectObjects([...hotelGroup.children, marker]).length ? "pointer" : "";
  });

  // ---------- time of day ----------
  const cur: Record<string, THREE.Color> = {};
  const keys = ["top", "horizon", "sun", "hemiSky", "hemiGround", "deep", "shallow", "land"] as const;
  const num = { sunPower: 0, elev: 0, azim: 0, hemi: 0, glow: 0 };
  let from: Look = LOOKS.sunset, to: Look = LOOKS.sunset, t0 = 0, dur = 1;

  const apply = (k: number) => {
    for (const key of keys) cur[key] = lerpColor(from[key], to[key], k);
    for (const key of Object.keys(num) as (keyof typeof num)[]) num[key] = from[key] + (to[key] - from[key]) * k;
    skyUniforms.uTop.value.copy(cur.top);
    skyUniforms.uHorizon.value.copy(cur.horizon);
    (scene.fog as THREE.Fog).color.copy(cur.horizon);
    seaUniforms.uFog.value.copy(cur.horizon);
    seaUniforms.uDeep.value.copy(cur.deep);
    seaUniforms.uShallow.value.copy(cur.shallow);
    seaUniforms.uSky.value.copy(cur.horizon).lerp(cur.top, 0.3);
    seaUniforms.uSun.value.copy(cur.sun).multiplyScalar(Math.min(1.2, num.sunPower / 2));
    hemi.color.copy(cur.hemiSky); hemi.groundColor.copy(cur.hemiGround); hemi.intensity = num.hemi;
    sun.color.copy(cur.sun); sun.intensity = num.sunPower;
    const dir = new THREE.Vector3();
    // west (left) at sunset, east (right) in the morning
    dir.set(Math.sin(num.azim) * Math.cos(num.elev), Math.sin(num.elev), -Math.cos(num.azim) * Math.cos(num.elev));
    sun.position.copy(dir).multiplyScalar(300);
    seaUniforms.uSunDir.value.copy(dir);
    sunDisc.position.copy(dir).multiplyScalar(820);
    sunDisc.lookAt(camera.position);
    (sunDisc.material as THREE.MeshBasicMaterial).color.copy(cur.sun);
    (sunDisc.material as THREE.MeshBasicMaterial).opacity = num.glow > 0.8 ? 0.55 : 1;
    sunDisc.scale.setScalar(num.glow > 0.8 ? 0.6 : 1);
    landMat.color.copy(cur.land);
    hillMat.color.copy(cur.land).lerp(new THREE.Color("#8f9a6a"), 0.45);
    towerMat.emissiveIntensity = num.glow * 1.4;
    hotelMat.emissiveIntensity = num.glow * 1.8;
    beam.intensity = num.glow * 60;
  };

  const snapshot = (): Look => ({ ...to, ...Object.fromEntries(keys.map((k) => [k, "#" + cur[k].getHexString()])), ...num });
  const setSky = (s: Sky, animate = opts.motion) => {
    from = snapshot();
    to = LOOKS[s];
    t0 = performance.now();
    dur = animate ? 1400 : 0;
    if (dur === 0) apply(1);
    if (!running) requestRender();
  };
  apply(1);

  // ---------- loop ----------
  let running = false, raf = 0, pending = false, disposed = false;
  const born = performance.now();
  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the whole bay in view on tall phone screens
    camera.fov = w / h < 1 ? 50 : w / h < 1.4 ? 46 : 38;
    // on wide screens the text card covers the left: shift the picture right
    if (w > 760) camera.setViewOffset(w, h, -Math.min(w * 0.2, 340), 0, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    requestRender();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  const frame = () => {
    if (disposed) return;
    const t = (performance.now() - born) / 1000;
    if (dur > 0) {
      const k = Math.min(1, (performance.now() - t0) / dur);
      apply(k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
      if (k >= 1) dur = 0;
    }
    if (opts.motion) {
      seaUniforms.uTime.value = t;
      marker.rotation.y = t * 1.2;
      marker.position.y = HH + 4.5 + Math.sin(t * 2) * 0.4;
      // swing back and forth between the limits until someone touches it
      if (controls.autoRotate && !userTouched) {
        const az = controls.getAzimuthalAngle();
        if (az > controls.maxAzimuthAngle - 0.02) controls.autoRotateSpeed = Math.abs(controls.autoRotateSpeed);
        if (az < controls.minAzimuthAngle + 0.02) controls.autoRotateSpeed = -Math.abs(controls.autoRotateSpeed);
      }
    }
    controls.update();
    renderer.render(scene, camera);
    if (running) raf = requestAnimationFrame(frame);
    else pending = false;
  };
  function requestRender() {
    if (running || pending || disposed) return;
    pending = true;
    raf = requestAnimationFrame(frame);
  }
  const start = () => { if (running || disposed) return; running = true; raf = requestAnimationFrame(frame); };
  const stop = () => { running = false; cancelAnimationFrame(raf); pending = false; };

  resize();
  requestRender();

  return {
    setSky,
    // with reduced motion, only draw when something changes
    play: () => (opts.motion ? start() : requestRender()),
    pause: stop,
    dispose: () => {
      disposed = true; stop(); ro.disconnect(); controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
      });
      facade.dispose(); lit.dispose();
      renderer.dispose();
    },
  };
}

function coastAt(x: number) {
  for (let i = 1; i < COAST.length; i++) {
    const [x0, y0] = COAST[i - 1], [x1, y1] = COAST[i];
    if (x >= x0 && x <= x1) return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
  }
  return 300;
}

/** Window textures repeat by size, so tall towers get more floors, not taller windows. */
function scaleUvByInstance(mat: THREE.MeshStandardMaterial) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace(
      "#include <uv_vertex>",
      `#include <uv_vertex>
      #ifdef USE_INSTANCING
        vec2 sc = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz)) * 0.32;
        if (abs(normal.y) > 0.5) sc = vec2(0.0);
        #ifdef USE_MAP
          vMapUv *= sc;
        #endif
        #ifdef USE_EMISSIVEMAP
          vEmissiveMapUv *= sc;
        #endif
      #endif`,
    );
  };
}

function fixUv(g: THREE.BufferGeometry, sx: number, sy: number) {
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const n = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, 0, 0);
    else uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy);
  }
}
