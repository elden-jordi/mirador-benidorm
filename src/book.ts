import { menu, datePair } from "./forms";
import { hotel, quote, checkStay, checkFit, room, euros, prettyDay, addDays, todayInSpain } from "../shared/pricing.js";

menu();

type State = {
  checkin: string; checkout: string; adults: number; children: number; infants: number;
  roomId: string; board: string; extras: string[];
};
type Avail = { rooms: { id: string; left: number; fits: boolean; reason: string | null; total: number }[]; parkingLeft: number };

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const form = $<HTMLFormElement>("#book");
const errorBox = $("#form-error");
const KEY = "m37-booking";

// ---------- state: from the address, else from this tab's last visit ----------
const params = new URLSearchParams(location.search);
const saved: Partial<State> = JSON.parse(sessionStorage.getItem(KEY) || "{}");
const num = (v: string | null, d: number) => (v !== null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d);
const state: State = {
  checkin: params.get("checkin") || saved.checkin || "",
  checkout: params.get("checkout") || saved.checkout || "",
  adults: num(params.get("adults"), saved.adults ?? 2),
  children: num(params.get("children"), saved.children ?? 0),
  infants: num(params.get("infants"), saved.infants ?? 0),
  roomId: params.get("room") || saved.roomId || "",
  board: saved.board || "room",
  extras: saved.extras || [],
};
if (state.checkin && state.checkin < todayInSpain()) { state.checkin = ""; state.checkout = ""; }
const save = () => sessionStorage.setItem(KEY, JSON.stringify(state));
let idempotencyKey = crypto.randomUUID();
let avail: Avail | null = null;

// ---------- step 1 ----------
const inEl = $<HTMLInputElement>("#checkin"), outEl = $<HTMLInputElement>("#checkout");
inEl.value = state.checkin; outEl.value = state.checkout;
datePair(inEl, outEl, () => { state.checkin = inEl.value; state.checkout = outEl.value; avail = null; save(); summary(); });
if (!inEl.value) { inEl.value = addDays(todayInSpain(), 14); outEl.value = addDays(inEl.value, 4); }
state.checkin = inEl.value; state.checkout = outEl.value;

const guestsRoot = $("[data-guests-inline]");
const renderGuests = () => {
  for (const s of guestsRoot.querySelectorAll<HTMLElement>(".stepper")) {
    const k = s.dataset.key as "adults" | "children" | "infants";
    s.querySelector("output")!.textContent = String(state[k]);
    const [minus, plus] = s.querySelectorAll<HTMLButtonElement>("button");
    minus.disabled = state[k] <= Number(s.dataset.min);
    plus.disabled = state[k] >= Number(s.dataset.max);
  }
};
guestsRoot.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-step]");
  if (!b) return;
  const s = b.closest<HTMLElement>(".stepper")!;
  const k = s.dataset.key as "adults" | "children" | "infants";
  state[k] = Math.min(Number(s.dataset.max), Math.max(Number(s.dataset.min), state[k] + Number(b.dataset.step)));
  avail = null; save(); renderGuests(); summary();
  if (b.disabled) s.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
});
renderGuests();

// ---------- steps ----------
let step = 1;
function go(n: number, focus = true) {
  step = n;
  for (const p of form.querySelectorAll<HTMLElement>("[data-panel]")) p.hidden = Number(p.dataset.panel) !== n;
  for (const li of document.querySelectorAll<HTMLElement>("#steps li")) {
    const k = Number(li.dataset.step);
    li.toggleAttribute("aria-current", k === n);
    if (k === n) li.setAttribute("aria-current", "step");
    li.classList.toggle("done", k < n);
  }
  hideError();
  summary();
  if (focus) {
    const h = form.querySelector<HTMLElement>(`#h-${n}`)!;
    h.focus({ preventScroll: true });
    h.scrollIntoView({ block: "start", behavior: "auto" });
    window.scrollBy(0, -90);
  }
}

function showError(msg: string) {
  errorBox.textContent = msg;
  errorBox.hidden = false;
  errorBox.scrollIntoView({ block: "center" });
}
function hideError() { errorBox.hidden = true; }

form.addEventListener("click", async (e) => {
  const t = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!t) return;
  if (t.dataset.back) go(Number(t.dataset.back));
  if (t.dataset.next) {
    const n = Number(t.dataset.next);
    if (n === 2) {
      const err = checkStay(state);
      if (err) return showError(err);
      t.disabled = true;
      try { await loadRooms(); go(2); }
      catch (x) { showError((x as Error).message); }
      finally { t.disabled = false; }
    }
    if (n === 3) {
      const r = avail?.rooms.find((x) => x.id === state.roomId);
      if (!r || !r.fits || r.left < 1) return showError("Choose a room that is free and fits your group.");
      renderBoards(); go(3);
    }
    if (n === 4) go(4);
  }
});

// ---------- step 2: rooms ----------
async function loadRooms() {
  const q = new URLSearchParams({
    checkin: state.checkin, checkout: state.checkout,
    adults: String(state.adults), children: String(state.children), infants: String(state.infants),
  });
  $("#rooms-loading").hidden = false;
  try {
    const res = await fetch("/api/availability?" + q);
    const body = await res.json();
    if (!res.ok) throw new Error(body.message || "Could not check rooms. Try again.");
    avail = body as Avail;
  } catch (e) {
    if (e instanceof TypeError) throw new Error("No connection. Check your internet and try again.");
    throw e;
  } finally {
    $("#rooms-loading").hidden = true;
  }
  renderRooms();
}

function renderRooms() {
  const box = $("#room-choices");
  box.querySelectorAll(".choice, .alert").forEach((n) => n.remove());
  // rooms you can book first, then the ones that don't fit or are full
  const rows = hotel.rooms.map((r) => ({ r, a: avail!.rooms.find((x) => x.id === r.id)! }))
    .sort((x, y) => Number(y.a.fits && y.a.left > 0) - Number(x.a.fits && x.a.left > 0));
  const ok = rows.filter(({ a }) => a.fits && a.left > 0);
  if (!ok.length) {
    const p = document.createElement("p");
    p.className = "alert info";
    p.textContent = "No room fits this group on these dates. Try other dates, fewer guests in one room, or email us.";
    box.append(p);
  }
  if (!ok.some(({ r }) => r.id === state.roomId)) state.roomId = ok[0]?.r.id ?? "";
  for (const { r, a } of rows) {
    const usable = a.fits && a.left > 0;
    const label = document.createElement("label");
    label.className = "choice";
    label.innerHTML = `
      <input type="radio" name="room" value="${r.id}" ${usable ? "" : "disabled"} ${r.id === state.roomId ? "checked" : ""}>
      <span class="c-title"><span class="swatch" style="background:${r.color}"></span>${r.name}${usable && a.left <= 3 ? `<span class="tag">${a.left === 1 ? "Last room" : `${a.left} left`}</span>` : ""}</span>
      <span class="c-price">${euros(a.total)}<small>${quote({ ...state, roomId: r.id }).nights} nights, room only</small></span>
      <span class="c-detail">${r.floors[0] === r.floors[1] ? `Floor ${r.floors[0]}` : `Floors ${r.floors[0]}–${r.floors[1]}`}, ${r.size} m². ${r.view}. ${r.beds}.</span>
      ${usable ? "" : `<span class="why">${a.fits ? "Fully booked on these dates." : a.reason}</span>`}`;
    box.append(label);
  }
  summary();
}
$("#room-choices").addEventListener("change", (e) => {
  state.roomId = (e.target as HTMLInputElement).value; save(); summary();
});

// ---------- step 3: meals and extras ----------
function renderBoards() {
  const b = $("#board-choices");
  b.querySelectorAll(".choice").forEach((n) => n.remove());
  const people = state.adults + state.children;
  const n = quote({ ...state, roomId: state.roomId }).nights;
  for (const x of hotel.boards) {
    const cost = (state.adults * x.adult + state.children * x.child) * n;
    const l = document.createElement("label");
    l.className = "choice";
    l.innerHTML = `<input type="radio" name="board" value="${x.id}" ${x.id === state.board ? "checked" : ""}>
      <span class="c-title">${x.name}</span>
      <span class="c-price">${cost ? "+ " + euros(cost) : "Included"}<small>${cost ? `€${x.adult} adult${state.children ? `, €${x.child} child` : ""}, a night` : `for ${people}`}</small></span>
      <span class="c-detail">${x.detail}</span>`;
    b.append(l);
  }

  const e = $("#extra-choices");
  e.querySelectorAll(".choice").forEach((x) => x.remove());
  if (!state.infants) state.extras = state.extras.filter((x) => x !== "cot");
  for (const x of hotel.extras) {
    if (x.id === "cot" && !state.infants) continue;
    const full = x.id === "parking" && avail && avail.parkingLeft < 1;
    if (full) state.extras = state.extras.filter((y) => y !== "parking");
    const price = x.per === "night" ? x.price * n : x.price;
    const l = document.createElement("label");
    l.className = "choice";
    l.innerHTML = `<input type="checkbox" name="extra" value="${x.id}" ${state.extras.includes(x.id) ? "checked" : ""} ${full ? "disabled" : ""}>
      <span class="c-title">${x.name}</span>
      <span class="c-price">${price ? "+ " + euros(price) : "Free"}<small>${x.per === "night" && price ? `€${x.price} a night` : ""}</small></span>
      <span class="c-detail">${x.detail}</span>
      ${full ? `<span class="why">The car park is full on these dates.</span>` : ""}`;
    e.append(l);
  }
  save(); summary();
}
$("#board-choices").addEventListener("change", (e) => { state.board = (e.target as HTMLInputElement).value; save(); summary(); });
$("#extra-choices").addEventListener("change", () => {
  state.extras = [...document.querySelectorAll<HTMLInputElement>('input[name="extra"]:checked')].map((x) => x.value);
  save(); summary();
});

// ---------- summary ----------
function summary() {
  const facts = $("#sum-facts"), lines = $("#sum-lines"), total = $("#sum-total"), note = $("#sum-note");
  const err = checkStay(state);
  const row = (k: string, v: string) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  if (err) { facts.innerHTML = ""; lines.innerHTML = ""; total.textContent = "–"; note.textContent = "Choose dates to see prices. VAT included. Nothing to pay now."; return; }
  const q0 = quote({ ...state, roomId: state.roomId || "city" });
  const who = [`${state.adults} ${state.adults === 1 ? "adult" : "adults"}`];
  if (state.children) who.push(`${state.children} ${state.children === 1 ? "child" : "children"}`);
  if (state.infants) who.push(`${state.infants} baby`);
  facts.innerHTML = row("Arrive", prettyDay(state.checkin)) + row("Leave", prettyDay(state.checkout)) + row("Nights", String(q0.nights)) + row("Guests", who.join(", "));
  const r = state.roomId && room(state.roomId);
  if (!r || step < 2) {
    lines.innerHTML = "";
    total.textContent = "–";
    note.textContent = "Choose a room to see the price. VAT included. Nothing to pay now.";
    return;
  }
  const q = quote({ ...state, roomId: r.id });
  lines.innerHTML = q.lines.map((l) => row(l.label, euros(l.amount))).join("");
  total.textContent = euros(q.total);
  note.textContent = `VAT included. You pay at the hotel. Free cancellation until ${prettyDay(q.freeUntil, { day: "numeric", month: "long" })}.`;
}

// ---------- submit ----------
const fields = { name: "#g-name", email: "#g-email", phone: "#g-phone", country: "#g-country", arrival: "#g-arrival", notes: "#g-notes" } as const;
function fieldError(name: keyof typeof fields, msg: string | null) {
  const el = $<HTMLInputElement>(fields[name]);
  const id = el.id + "-err";
  document.getElementById(id)?.remove();
  el.removeAttribute("aria-invalid");
  const described = (el.getAttribute("aria-describedby") || "").split(" ").filter((x) => x && x !== id);
  if (msg) {
    const p = document.createElement("p");
    p.className = "err"; p.id = id; p.textContent = msg;
    el.after(p);
    el.setAttribute("aria-invalid", "true");
    described.unshift(id);
  }
  if (described.length) el.setAttribute("aria-describedby", described.join(" ")); else el.removeAttribute("aria-describedby");
}

function localCheck() {
  const v = (k: keyof typeof fields) => $<HTMLInputElement>(fields[k]).value.trim();
  const errs: Partial<Record<keyof typeof fields, string>> = {};
  if (v("name").length < 2) errs.name = "Enter the name of the person staying.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v("email"))) errs.email = "Enter an email like name@example.com.";
  if (!/^\+?[\d\s().-]{6,24}$/.test(v("phone"))) errs.phone = "Enter a phone number with the country code, like +44 7700 900123.";
  if (!v("country")) errs.country = "Choose your country.";
  for (const k of Object.keys(fields) as (keyof typeof fields)[]) fieldError(k, errs[k] ?? null);
  return errs;
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideError();
  const errs = localCheck();
  const first = Object.keys(errs)[0] as keyof typeof fields | undefined;
  if (first) { showError("Check the highlighted fields."); $(fields[first]).focus(); return; }
  if (!$<HTMLInputElement>("#g-terms").checked) { showError("Tick the box to accept the booking terms."); $("#g-terms").focus(); return; }
  const r = room(state.roomId);
  if (!r || checkFit(r, state)) { go(2); return showError("Choose a room that fits your group."); }

  const btn = $<HTMLButtonElement>("#confirm");
  btn.disabled = true; btn.textContent = "Booking…";
  const full = quote({ ...state });
  const body = {
    ...state, idempotencyKey, accepted: true, acceptedTotal: full.total,
    guest: Object.fromEntries(Object.entries(fields).map(([k, s]) => [k, $<HTMLInputElement>(s).value])),
  };
  try {
    const res = await fetch("/api/bookings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json();
    if (res.ok) return done(data);
    if (data.fields) {
      for (const [k, m] of Object.entries(data.fields)) fieldError(k as keyof typeof fields, m as string);
      const k0 = Object.keys(data.fields)[0] as keyof typeof fields;
      showError(data.message); $(fields[k0]).focus();
    } else if (data.code === "unavailable") {
      await loadRooms(); go(2); showError(data.message);
    } else if (data.code === "parkingFull") {
      await loadRooms(); renderBoards(); go(3); showError(data.message);
    } else if (data.code === "priceChanged") {
      summary(); showError(data.message);
    } else {
      showError(data.message || "Something went wrong. Try again, or email us.");
    }
  } catch {
    showError("No connection. Your room is not booked yet. Check your internet and press Confirm booking again.");
  } finally {
    btn.disabled = false; btn.textContent = "Confirm booking";
  }
});

type Booking = {
  ref: string; roomName: string; checkin: string; checkout: string; total: number; email: string; name: string;
  lines: { label: string; amount: number }[]; freeUntil: string; adults: number; children: number; infants: number;
};
function done(b: Booking) {
  sessionStorage.removeItem(KEY);
  idempotencyKey = crypto.randomUUID();
  form.hidden = true;
  $("#steps").hidden = true;
  const d = $("#done");
  d.hidden = false;
  $("#done-ref").textContent = b.ref;
  $("#done-body").innerHTML = `
    <dl class="summary-dl">
      <div><dt>Name</dt><dd></dd></div>
      <div><dt>Room</dt><dd>${b.roomName}</dd></div>
      <div><dt>Arrive</dt><dd>${prettyDay(b.checkin)}, from ${hotel.checkIn}</dd></div>
      <div><dt>Leave</dt><dd>${prettyDay(b.checkout)}, by ${hotel.checkOut}</dd></div>
      <div><dt>Total, paid at the hotel</dt><dd>${euros(b.total)}</dd></div>
    </dl>
    <p class="alert ok">Free cancellation until ${prettyDay(b.freeUntil, { day: "numeric", month: "long", year: "numeric" })}. To see or cancel it, use your reference and <strong></strong>.</p>
    <p>Keep the reference. In a real hotel a confirmation email would follow; this demo does not send email.</p>`;
  d.querySelector("dd")!.textContent = b.name;
  d.querySelector(".alert strong")!.textContent = b.email;
  ($("#done-manage") as HTMLAnchorElement).href = `/manage?ref=${encodeURIComponent(b.ref)}`;
  const ics = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Mirador 37//Booking//EN", "BEGIN:VEVENT",
    `UID:${b.ref}@mirador37.example`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${b.checkin.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${b.checkout.replace(/-/g, "")}`,
    `SUMMARY:Hotel Mirador 37\\, Benidorm (${b.ref})`, `LOCATION:${hotel.address.street}\\, ${hotel.address.town.replace(/,/g, "\\,")}`,
    `DESCRIPTION:${b.roomName}. Check in from ${hotel.checkIn}. Booking ${b.ref}.`, "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  ($("#done-ics") as HTMLAnchorElement).href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  $("#done-title").focus();
  window.scrollTo(0, 0);
}
$("#done-print").addEventListener("click", () => print());

// ---------- start ----------
// Coming from "See rooms and prices" on the home page: go straight to the rooms.
summary();
if (params.get("checkin") && !checkStay(state)) {
  loadRooms().then(() => go(2, false)).catch((e) => showError(e.message));
} else if (params.get("room") && !checkStay(state)) {
  // From a room's "Check dates" button: stay on dates, the room is already chosen.
  summary();
}
