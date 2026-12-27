// Price and rule checks, used by both the browser and the server.
// The server always recalculates: the browser's numbers are only a preview.
import hotel from "./hotel.json" with { type: "json" };

export { hotel };

const DAY = 86400000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** "2027-07-14" -> UTC milliseconds, or NaN */
export function parseDay(s) {
  if (typeof s !== "string" || !ISO.test(s)) return NaN;
  const t = Date.parse(s + "T00:00:00Z");
  return new Date(t).toISOString().slice(0, 10) === s ? t : NaN;
}

export function toDay(t) {
  return new Date(t).toISOString().slice(0, 10);
}

export function todayInSpain() {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
}

export function addDays(day, n) {
  return toDay(parseDay(day) + n * DAY);
}

export function nightsBetween(checkin, checkout) {
  return Math.round((parseDay(checkout) - parseDay(checkin)) / DAY);
}

export function seasonOf(day) {
  const m = Number(day.slice(5, 7));
  for (const [k, months] of Object.entries(hotel.seasons)) if (months.includes(m)) return k;
  return "mid";
}

export function room(id) {
  return hotel.rooms.find((r) => r.id === id);
}

/** Each night of the stay, as YYYY-MM-DD */
export function nights(checkin, checkout) {
  const out = [];
  for (let t = parseDay(checkin); t < parseDay(checkout); t += DAY) out.push(toDay(t));
  return out;
}

/**
 * Checks dates and guest numbers. Returns an error message, or null.
 * children = ages 3-12, infants = under 3 (free, need a cot, not counted in maxGuests).
 */
export function checkStay({ checkin, checkout, adults, children, infants }) {
  const a = parseDay(checkin);
  const b = parseDay(checkout);
  if (Number.isNaN(a) || Number.isNaN(b)) return "Choose your arrival and departure dates.";
  const today = parseDay(todayInSpain());
  if (a < today) return "Your arrival date is in the past.";
  if (b <= a) return "Your departure must be after your arrival.";
  if ((a - today) / DAY > hotel.bookAheadDays) return `You can book up to ${hotel.bookAheadDays} days ahead.`;
  if ((b - a) / DAY > hotel.maxNights) return `Stays online are up to ${hotel.maxNights} nights. For longer, email us.`;
  for (const [n, min, label] of [[adults, 1, "adults"], [children, 0, "children"], [infants, 0, "babies"]]) {
    if (!Number.isInteger(n) || n < min || n > 8) return `Check the number of ${label}.`;
  }
  return null;
}

/** Does this group fit in this room? Returns an error message, or null. */
export function checkFit(r, { adults, children, infants }) {
  if (adults > r.maxAdults) return `${r.name} sleeps up to ${r.maxAdults} adults.`;
  if (adults + children > r.maxGuests) return `${r.name} sleeps up to ${r.maxGuests} people, not counting babies.`;
  if (infants > 1) return "We can add one cot per room. For more, book a second room.";
  return null;
}

/**
 * Full price of a stay. Money in whole euros, VAT included.
 * Returns { lines: [{label, amount}], total, nights, perNight: [...] }
 */
export function quote({ roomId, checkin, checkout, adults, children, infants = 0, board = "room", extras = [] }) {
  const r = room(roomId);
  if (!r) throw new Error("unknownRoom");
  const b = hotel.boards.find((x) => x.id === board);
  if (!b) throw new Error("unknownBoard");
  const list = nights(checkin, checkout);
  const n = list.length;
  const lines = [];

  const perNight = list.map((d) => r.prices[seasonOf(d)]);
  const roomTotal = perNight.reduce((s, x) => s + x, 0);
  lines.push({ label: `${r.name}, ${n} ${n === 1 ? "night" : "nights"}`, amount: roomTotal });

  const extraAdults = Math.max(0, adults - 2);
  if (extraAdults) lines.push({ label: `Extra adult × ${extraAdults}`, amount: extraAdults * hotel.guestPricing.extraAdult * n });
  if (children) lines.push({ label: `Child 3–12 × ${children}`, amount: children * hotel.guestPricing.child * n });

  if (b.adult || b.child) {
    lines.push({ label: `${b.name} for ${adults + children}`, amount: (adults * b.adult + children * b.child) * n });
  }

  for (const id of new Set(extras)) {
    const e = hotel.extras.find((x) => x.id === id);
    if (!e) throw new Error("unknownExtra");
    if (id === "cot" && !infants) continue;
    lines.push({ label: e.name, amount: e.per === "night" ? e.price * n : e.price });
  }

  const total = lines.reduce((s, l) => s + l.amount, 0);
  const freeUntil = addDays(checkin, -hotel.freeCancelDays);
  return { lines, total, nights: n, freeUntil, room: r.id, firstNight: perNight[0] ?? 0 };
}

export function euros(n) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "EUR", maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
}

export function prettyDay(day, opts = { weekday: "short", day: "numeric", month: "short", year: "numeric" }) {
  return new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: "UTC" }).format(new Date(parseDay(day)));
}
