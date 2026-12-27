// The rooms section: our tower, floor by floor, coloured by room type.
// Tap a band of floors (or a button in the list) to select it.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import hotel from "../../shared/hotel.json";

export type Band = "low" | "city" | "sea" | "access" | "family" | "suite" | "roof";

const FLOOR = 0.5;
const W = 6, D = 4;

function bandOf(f: number): Band {
  if (f <= 1) return "low";
  if (f >= 25) return "roof";
  const r = hotel.rooms.find((x) => x.id !== "access" && f >= x.floors[0] && f <= x.floors[1]);
  return (r?.id as Band) ?? "city";
}

export function createTower(canvas: HTMLCanvasElement, opts: { motion: boolean; onPick: (b: Band) => void }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#cfe0f5");
  scene.fog = new THREE.Fog("#cfe0f5", 34, 80);

  const camera = new THREE.PerspectiveCamera(32, 0.8, 0.5, 200);
  camera.position.set(19, 9, 27);

  scene.add(new THREE.HemisphereLight("#eef3ff", "#a9b4d4", 1.7));
  const key = new THREE.DirectionalLight("#fff1dc", 2.2);
  key.position.set(10, 20, 14);
  scene.add(key);

  // ground: promenade, sand, sea
  const ground = new THREE.Mesh(new THREE.BoxGeometry(60, 0.2, 60), new THREE.MeshLambertMaterial({ color: "#dfe7f2" }));
  ground.position.set(0, -0.1, -18);
  const sand = new THREE.Mesh(new THREE.BoxGeometry(60, 0.2, 8), new THREE.MeshLambertMaterial({ color: "#f3dca4" }));
  sand.position.set(0, -0.12, 16);
  const water = new THREE.Mesh(new THREE.BoxGeometry(60, 0.2, 40), new THREE.MeshStandardMaterial({ color: "#1d4fd8", roughness: 0.25 }));
  water.position.set(0, -0.2, 40);
  const garden = new THREE.Mesh(new THREE.BoxGeometry(9, 0.15, 3.5), new THREE.MeshLambertMaterial({ color: "#2e9e8f" }));
  garden.position.set(-1, 0.02, 4.4);
  const gardenPool = new THREE.Mesh(new THREE.BoxGeometry(4, 0.05, 1.6), new THREE.MeshBasicMaterial({ color: "#6fd8ff" }));
  gardenPool.position.set(-2, 0.12, 4.5);
  scene.add(ground, sand, water, garden, gardenPool);

  // materials per band
  const colors: Record<Band, string> = {
    low: "#eaf1f7", roof: "#5fd0ff",
    ...Object.fromEntries(hotel.rooms.map((r) => [r.id, r.color])),
  } as Record<Band, string>;
  const mats = Object.fromEntries(
    (Object.keys(colors) as Band[]).map((b) => [b, new THREE.MeshStandardMaterial({ color: colors[b], roughness: 0.45, metalness: 0.05 })]),
  ) as Record<Band, THREE.MeshStandardMaterial>;
  const slabMat = new THREE.MeshLambertMaterial({ color: "#ffffff" });
  const railMat = new THREE.MeshStandardMaterial({ color: "#ffffff", transparent: true, opacity: 0.55 });
  const glassMat = new THREE.MeshStandardMaterial({ color: "#9fd4ff", roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.85 });

  const pickables: THREE.Mesh[] = [];
  const tower = new THREE.Group();
  scene.add(tower);

  for (let f = 0; f <= 25; f++) {
    const band = bandOf(f);
    const y = f * FLOOR;
    const suite = band === "suite";
    const w = suite ? W - 1.4 : W, d = suite ? D - 0.8 : D;
    const zShift = suite ? -0.4 : 0;

    const slab = new THREE.Mesh(new THREE.BoxGeometry(W + 0.24, 0.07, D + (f >= 8 && f < 25 ? 0.9 : 0.24)), slabMat);
    slab.position.set(0, y + 0.035, f >= 8 && f < 25 ? 0.33 : 0);
    tower.add(slab);
    if (f === 25) {
      // roof: pool, deck, pergola
      const deck = new THREE.Mesh(new THREE.BoxGeometry(W, 0.12, D), mats.roof);
      deck.position.set(0, y + 0.12, 0);
      deck.userData.band = "roof";
      const pool = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.05, 1.5), new THREE.MeshBasicMaterial({ color: "#7fe0ff" }));
      pool.position.set(-0.8, y + 0.2, 0.8);
      const pergola = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.06, 1.6), new THREE.MeshLambertMaterial({ color: "#ffb400" }));
      pergola.position.set(1.8, y + 0.85, -0.9);
      for (const [px, pz] of [[1, -0.2], [2.6, -0.2], [1, -1.6], [2.6, -1.6]]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.7, 0.06), slabMat);
        post.position.set(px, y + 0.5, pz);
        tower.add(post);
      }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(W, 0.25, 0.04), railMat);
      rail.position.set(0, y + 0.3, D / 2);
      tower.add(deck, pool, pergola, rail);
      pickables.push(deck, pool);
      continue;
    }

    const h = FLOOR - 0.07;
    const addBody = (bw: number, x: number, b: Band) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, h, d), b === "low" ? glassMat : mats[b]);
      m.position.set(x, y + 0.07 + h / 2, zShift);
      m.userData.band = b;
      tower.add(m);
      pickables.push(m);
      // window mullions
      if (b !== "low") {
        for (let i = 1; i < 6; i++) {
          const mul = new THREE.Mesh(new THREE.BoxGeometry(0.04, h, d + 0.02), slabMat);
          mul.position.set(x - bw / 2 + (bw / 6) * i, y + 0.07 + h / 2, zShift);
          mul.userData.band = b;
          tower.add(mul);
        }
      }
    };
    if (f === 8) {
      // the four step-free rooms take the east end of floor 8
      addBody(w * 0.35, w / 2 - (w * 0.35) / 2, "access");
      addBody(w * 0.65, -w / 2 + (w * 0.65) / 2, "sea");
    } else {
      addBody(w, 0, band);
    }
    if (f >= 8) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(W, 0.18, 0.03), railMat);
      rail.position.set(0, y + 0.16, D / 2 + 0.78);
      tower.add(rail);
    }
    if (suite) {
      for (const lx of [-2, -1, 1.2]) {
        const lounger = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.08, 0.8), new THREE.MeshLambertMaterial({ color: "#ffffff" }));
        lounger.position.set(lx, y + 0.12, D / 2 + 0.25);
        tower.add(lounger);
      }
    }
  }

  // ---------- controls ----------
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 6.5, 0);
  controls.enableDamping = true;
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.minPolarAngle = 1.0;
  controls.maxPolarAngle = 1.52;
  controls.rotateSpeed = 0.6;
  controls.autoRotate = opts.motion;
  controls.autoRotateSpeed = 0.6;
  controls.update();
  canvas.style.touchAction = "pan-y";
  controls.addEventListener("start", () => { controls.autoRotate = false; });
  controls.addEventListener("change", () => requestRender());

  // ---------- picking ----------
  const ray = new THREE.Raycaster();
  const ndc = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  };
  const hit = (e: PointerEvent): Band | null => {
    ray.setFromCamera(ndc(e), camera);
    const h = ray.intersectObjects(pickables, false)[0];
    return (h?.object.userData.band as Band) ?? null;
  };
  let hover: Band | null = null;
  let down = { x: 0, y: 0 };
  canvas.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener("pointerup", (e) => {
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    const b = hit(e);
    if (b) { select(b); opts.onPick(b); }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (e.buttons || e.pointerType !== "mouse") return;
    const b = hit(e);
    if (b !== hover) { hover = b; canvas.style.cursor = b ? "pointer" : ""; paint(); }
  });
  canvas.addEventListener("pointerleave", () => { hover = null; paint(); });

  // ---------- selection ----------
  let selected: Band = "sea";
  const dim = new THREE.Color("#e4ebf5");
  const paint = () => {
    for (const b of Object.keys(mats) as Band[]) {
      const m = mats[b];
      const on = b === selected || b === hover;
      m.color.set(colors[b]);
      if (!on) m.color.lerp(dim, 0.62);
      m.emissive.set(on ? colors[b] : "#000000");
      m.emissiveIntensity = b === selected ? 0.28 : b === hover ? 0.15 : 0;
    }
    glassMat.opacity = selected === "low" || hover === "low" ? 0.95 : 0.5;
    requestRender();
  };

  const heightOf = (b: Band) => {
    if (b === "low") return 1;
    if (b === "roof") return 25 * FLOOR;
    const r = hotel.rooms.find((x) => x.id === b)!;
    return ((r.floors[0] + r.floors[1] + 1) / 2) * FLOOR;
  };
  let goalY = heightOf(selected);
  function select(b: Band) {
    selected = b;
    goalY = THREE.MathUtils.clamp(heightOf(b), 3.5, 10.5);
    paint();
    if (!running) {
      // jump straight there when nothing is animating
      const dy = goalY - controls.target.y;
      controls.target.y += dy; camera.position.y += dy;
      controls.update();
      requestRender();
    }
  }

  // ---------- loop ----------
  let running = false, pending = false, raf = 0, disposed = false;
  const frame = () => {
    if (disposed) return;
    const dy = goalY - controls.target.y;
    if (Math.abs(dy) > 0.005) { controls.target.y += dy * 0.08; camera.position.y += dy * 0.08; }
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
  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h > 1 ? 30 : 34;
    camera.updateProjectionMatrix();
    requestRender();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();
  select("sea");

  return {
    select,
    play: () => { if (opts.motion && !running) { running = true; raf = requestAnimationFrame(frame); } else requestRender(); },
    pause: () => { running = false; cancelAnimationFrame(raf); pending = false; },
    dispose: () => {
      disposed = true; cancelAnimationFrame(raf); ro.disconnect(); controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | undefined;
        mat?.dispose?.();
      });
      renderer.dispose();
    },
  };
}
