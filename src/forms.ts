// Shared form bits: the guests picker and the arrive/leave date pair.
import { addDays, todayInSpain, parseDay } from "../shared/pricing.js";

export type Guests = { adults: number; children: number; infants: number };

export function guestsLabel(g: Guests) {
  const parts = [`${g.adults} ${g.adults === 1 ? "adult" : "adults"}`];
  if (g.children) parts.push(`${g.children} ${g.children === 1 ? "child" : "children"}`);
  if (g.infants) parts.push(`${g.infants} ${g.infants === 1 ? "baby" : "babies"}`);
  return parts.join(", ");
}

/** Wires up a [data-guests] block. Calls onChange whenever a number changes. */
export function guestsPicker(root: HTMLElement, onChange?: (g: Guests) => void) {
  const toggle = root.querySelector<HTMLButtonElement>(":scope > button")!;
  const panel = root.querySelector<HTMLElement>(".guests-panel")!;
  const input = (k: string) => root.querySelector<HTMLInputElement>(`input[name="${k}"]`)!;
  const value = (): Guests => ({
    adults: Number(input("adults").value), children: Number(input("children").value), infants: Number(input("infants").value),
  });

  const render = () => {
    const g = value();
    for (const s of root.querySelectorAll<HTMLElement>(".stepper")) {
      const k = s.dataset.key as keyof Guests;
      const n = g[k];
      s.querySelector("output")!.textContent = String(n);
      const [minus, plus] = s.querySelectorAll<HTMLButtonElement>("button");
      minus.disabled = n <= Number(s.dataset.min);
      plus.disabled = n >= Number(s.dataset.max);
    }
    toggle.textContent = guestsLabel(g);
  };

  const open = (yes: boolean) => {
    panel.hidden = !yes;
    toggle.setAttribute("aria-expanded", String(yes));
    if (yes) {
      // open downwards when there is no room above
      root.classList.toggle("down", root.getBoundingClientRect().top < (panel.offsetHeight || 260) + 90);
      panel.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    }
  };

  toggle.addEventListener("click", () => open(panel.hidden === true));
  panel.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.hasAttribute("data-close")) { open(false); toggle.focus(); return; }
    const s = b.closest<HTMLElement>(".stepper");
    if (!s) return;
    const el = input(s.dataset.key!);
    el.value = String(Math.min(Number(s.dataset.max), Math.max(Number(s.dataset.min), Number(el.value) + Number(b.dataset.step))));
    render();
    // keep focus on a usable button when one becomes disabled
    if (b.disabled) s.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    onChange?.(value());
  });
  root.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) { open(false); toggle.focus(); }
  });
  document.addEventListener("click", (e) => {
    if (!panel.hidden && !root.contains(e.target as Node)) open(false);
  });

  const set = (g: Partial<Guests>) => {
    for (const [k, v] of Object.entries(g)) if (Number.isFinite(v)) input(k).value = String(v);
    render();
  };
  render();
  return { value, set };
}

/** Keeps "leave" after "arrive", and both within the bookable window. */
export function datePair(inEl: HTMLInputElement, outEl: HTMLInputElement, onChange?: () => void) {
  const today = todayInSpain();
  inEl.min = today;
  inEl.max = addDays(today, 365);
  const sync = () => {
    if (inEl.value && !Number.isNaN(parseDay(inEl.value))) {
      outEl.min = addDays(inEl.value, 1);
      outEl.max = addDays(inEl.value, 30);
      if (!outEl.value || outEl.value <= inEl.value) outEl.value = addDays(inEl.value, 3);
    } else {
      outEl.min = addDays(today, 1);
    }
  };
  inEl.addEventListener("change", () => { sync(); onChange?.(); });
  outEl.addEventListener("change", () => onChange?.());
  sync();
}

export function menu() {
  const btn = document.querySelector<HTMLButtonElement>(".menu-btn");
  const nav = document.getElementById("site-nav");
  if (!btn || !nav) return;
  const set = (open: boolean) => {
    nav.classList.toggle("open", open);
    btn.setAttribute("aria-expanded", String(open));
    btn.textContent = open ? "Close" : "Menu";
  };
  btn.addEventListener("click", () => set(!nav.classList.contains("open")));
  nav.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest("a")) set(false); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && nav.classList.contains("open")) { set(false); btn.focus(); }
  });
  // highlight the current page
  for (const a of nav.querySelectorAll<HTMLAnchorElement>("a")) {
    if (a.pathname === location.pathname && !a.hash && location.pathname !== "/") a.setAttribute("aria-current", "page");
  }
}

/** Should 3D start by itself? Returns "on", "ask" (offer a button) or "never" (no WebGL). */
export function threeMode(): "on" | "ask" | "never" {
  try {
    const c = document.createElement("canvas");
    if (!(c.getContext("webgl2") || c.getContext("webgl"))) return "never";
  } catch { return "never"; }
  const saved = localStorage.getItem("m37-3d");
  if (saved === "on") return "on";
  if (saved === "off") return "ask";
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  if (nav.connection?.saveData) return "ask";
  if ((nav.deviceMemory ?? 8) < 2 || (navigator.hardwareConcurrency ?? 8) < 3) return "ask";
  return "on";
}

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
