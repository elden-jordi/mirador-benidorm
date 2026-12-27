import { menu, guestsPicker, datePair, threeMode, reducedMotion } from "./forms";
import type { Sky } from "./three/bay";
import type { Band } from "./three/tower";

menu();

// ---------- quick search ----------
const qs = document.getElementById("quick-search") as HTMLFormElement;
guestsPicker(qs.querySelector("[data-guests]")!);
datePair(qs.querySelector("#qs-in")!, qs.querySelector("#qs-out")!);

// ---------- 3D: shared on/off ----------
const motion = !reducedMotion();
let mode = threeMode();
type Scene = { play(): void; pause(): void; dispose(): void };
const scenes = new Set<{ start: () => Promise<void>; stop: () => void }>();

/** Starts a scene when its stage is on screen, pauses it when not. */
function stage(el: HTMLElement, make: (canvas: HTMLCanvasElement) => Promise<Scene>, poster: HTMLElement) {
  let scene: Scene | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let visible = false;
  const entry = {
    async start() {
      if (scene) return;
      canvas = document.createElement("canvas");
      canvas.tabIndex = 0;
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", (poster.getAttribute("alt") || "") + " 3D view: drag, or use the left and right arrow keys, to turn it.");
      el.prepend(canvas);
      try {
        scene = await make(canvas);
        // hide the picture only once the first frame is drawn
        requestAnimationFrame(() => requestAnimationFrame(() => { poster.hidden = true; }));
        if (visible && !document.hidden) scene.play();
      } catch (e) {
        console.warn("3D view could not start", e);
        canvas.remove(); canvas = null; scene = null;
        poster.hidden = false;
      }
    },
    stop() {
      scene?.dispose(); scene = null;
      canvas?.remove(); canvas = null;
      poster.hidden = false;
    },
  };
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && mode === "on") entry.start().then(() => scene?.play());
    else scene?.pause();
  }, { rootMargin: "200px" }).observe(el);
  document.addEventListener("visibilitychange", () => { if (document.hidden) scene?.pause(); else if (visible) scene?.play(); });
  scenes.add(entry);
  return { get scene() { return scene; } };
}

// ---------- hero bay ----------
const bayStage = document.getElementById("bay-stage")!;
const skyControl = document.getElementById("sky-control") as HTMLFieldSetElement;
const toggle = document.getElementById("bay-toggle") as HTMLButtonElement;
const hint = document.getElementById("bay-hint")!;
let bay: { setSky(s: Sky): void } | null = null;

const bayStageCtl = stage(bayStage, async (canvas) => {
  const { createBay } = await import("./three/bay");
  const s = createBay(canvas, {
    motion,
    onHotel: () => document.getElementById("rooms")?.scrollIntoView({ behavior: motion ? "smooth" : "auto" }),
  });
  bay = s;
  const chosen = skyControl.querySelector<HTMLInputElement>("input:checked")?.value as Sky;
  if (chosen && chosen !== "sunset") s.setSky(chosen);
  skyControl.hidden = false;
  hint.hidden = false;
  return s;
}, document.getElementById("bay-poster")!);

skyControl.addEventListener("change", (e) => {
  const v = (e.target as HTMLInputElement).value as Sky;
  bay?.setSky(v);
});

// ---------- rooms tower ----------
const roomData = JSON.parse(document.getElementById("room-data")!.textContent!) as { rooms: Record<string, string>; roof: string; low: string };
const detail = document.getElementById("room-detail")!;
detail.removeAttribute("aria-live");
const status = document.createElement("p");
status.className = "visually-hidden";
status.setAttribute("role", "status");
detail.before(status);
const floorButtons = [...document.querySelectorAll<HTMLButtonElement>(".floor-list button")];
let tower: { select(b: Band): void } | null = null;

function showBand(b: Band, from: "list" | "tower") {
  for (const btn of floorButtons) btn.setAttribute("aria-pressed", String((btn.dataset.room || btn.dataset.floor) === b));
  detail.innerHTML = b === "roof" ? roomData.roof : b === "low" ? roomData.low : roomData.rooms[b];
  status.textContent = "Showing " + (detail.querySelector("h3")?.textContent ?? "");
  if (from === "list") tower?.select(b);
  if (from === "tower" && matchMedia("(max-width: 860px)").matches) {
    detail.scrollIntoView({ behavior: motion ? "smooth" : "auto", block: "nearest" });
  }
}
for (const btn of floorButtons) btn.addEventListener("click", () => showBand((btn.dataset.room || btn.dataset.floor) as Band, "list"));

const towerNote = document.getElementById("tower-note")!;
stage(document.getElementById("tower-stage")!, async (canvas) => {
  const { createTower } = await import("./three/tower");
  const t = createTower(canvas, { motion, onPick: (b) => showBand(b, "tower") });
  tower = t;
  const pressed = floorButtons.find((b) => b.getAttribute("aria-pressed") === "true");
  if (pressed) t.select((pressed.dataset.room || pressed.dataset.floor) as Band);
  towerNote.hidden = false;
  return t;
}, document.getElementById("tower-poster")!);

// ---------- 3D on/off button ----------
function renderToggle() {
  if (mode === "never") { toggle.hidden = true; return; }
  toggle.hidden = false;
  toggle.textContent = mode === "on" ? "Turn off 3D" : "Turn on 3D";
  toggle.setAttribute("aria-pressed", String(mode === "on"));
}
toggle.addEventListener("click", () => {
  mode = mode === "on" ? "ask" : "on";
  localStorage.setItem("m37-3d", mode === "on" ? "on" : "off");
  for (const s of scenes) mode === "on" ? s.start() : s.stop();
  if (mode !== "on") { skyControl.hidden = true; hint.hidden = true; towerNote.hidden = true; bay = null; tower = null; }
  renderToggle();
  void bayStageCtl;
});
renderToggle();

// ---------- map pins ----------
const info = document.getElementById("map-info")!;
const pins = [...document.querySelectorAll<SVGGElement>(".map-pin")];
const choose = (p: SVGGElement) => {
  for (const q of pins) q.setAttribute("aria-pressed", String(q === p));
  info.innerHTML = "";
  const para = document.createElement("p");
  const strong = document.createElement("strong");
  strong.textContent = p.dataset.name + ". ";
  para.append(strong, p.dataset.info ?? "");
  info.append(para);
};
for (const p of pins) {
  p.addEventListener("click", () => choose(p));
  p.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(p); } });
}

// ---------- weather bars ----------
for (const row of document.querySelectorAll<HTMLTableRowElement>("#weather-table tr[data-bars]")) {
  for (const td of row.querySelectorAll("td")) {
    const v = Number(td.textContent);
    const bar = document.createElement("span");
    bar.className = "bar" + (row.dataset.bars === "sea" ? " sea" : "");
    bar.style.height = `${Math.round((v - 8) * 2.4)}px`;
    bar.setAttribute("aria-hidden", "true");
    td.classList.add("barcell");
    td.prepend(bar);
  }
}

// ---------- sticky book button on phones, once the hero form is out of view ----------
const dock = document.getElementById("book-dock")!;
new IntersectionObserver(([e]) => dock.classList.toggle("show", !e.isIntersecting && e.boundingClientRect.top < 0)).observe(qs);
