// One server for everything: the pages, and the booking API.
//   npm run dev    -> pages come from Vite, with live reload
//   npm start      -> pages come from dist/ (run `npm run build` first)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import {
  hotel, room, quote, checkStay, checkFit, nights, todayInSpain, parseDay,
} from "../shared/pricing.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PROD = process.argv.includes("--prod") || process.env.NODE_ENV === "production";
const PORT = Number(process.env.PORT) || 5173;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || "";

// ---------- database ----------
const dataDir = process.env.DATA_DIR || path.join(ROOT, "data");
fs.mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(path.join(dataDir, "bookings.db"));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS bookings (
    ref TEXT PRIMARY KEY,
    idem TEXT UNIQUE,
    created TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'confirmed',
    cancelled TEXT,
    room TEXT NOT NULL,
    checkin TEXT NOT NULL,
    checkout TEXT NOT NULL,
    adults INTEGER NOT NULL,
    children INTEGER NOT NULL,
    infants INTEGER NOT NULL,
    board TEXT NOT NULL,
    extras TEXT NOT NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    country TEXT NOT NULL,
    arrival TEXT,
    notes TEXT,
    total INTEGER NOT NULL,
    lines TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS by_room_dates ON bookings (room, status, checkin, checkout);
`);

const countRoomNight = db.prepare(
  "SELECT COUNT(*) AS n FROM bookings WHERE room = ? AND status = 'confirmed' AND checkin <= ? AND checkout > ?",
);
const countParkingNight = db.prepare(
  "SELECT COUNT(*) AS n FROM bookings WHERE status = 'confirmed' AND checkin <= ? AND checkout > ? AND extras LIKE '%\"parking\"%'",
);
const insertBooking = db.prepare(`INSERT INTO bookings
  (ref, idem, created, room, checkin, checkout, adults, children, infants, board, extras, name, email, phone, country, arrival, notes, total, lines)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
const byRef = db.prepare("SELECT * FROM bookings WHERE ref = ?");
const byIdem = db.prepare("SELECT * FROM bookings WHERE idem = ?");
const cancelStmt = db.prepare("UPDATE bookings SET status = 'cancelled', cancelled = ? WHERE ref = ? AND status = 'confirmed'");

/** Rooms of this type still free on every night of the stay */
function roomsLeft(roomId, checkin, checkout) {
  const r = room(roomId);
  let left = r.count;
  for (const d of nights(checkin, checkout)) left = Math.min(left, r.count - countRoomNight.get(roomId, d, d).n);
  return Math.max(0, left);
}

function parkingLeft(checkin, checkout) {
  const stock = hotel.extras.find((e) => e.id === "parking").stock;
  let left = stock;
  for (const d of nights(checkin, checkout)) left = Math.min(left, stock - countParkingNight.get(d, d).n);
  return Math.max(0, left);
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function newRef() {
  for (;;) {
    const bytes = crypto.randomBytes(6);
    const ref = "M37-" + [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
    if (!byRef.get(ref)) return ref;
  }
}

function publicBooking(b) {
  return {
    ref: b.ref, status: b.status, room: b.room, roomName: room(b.room)?.name,
    checkin: b.checkin, checkout: b.checkout, adults: b.adults, children: b.children, infants: b.infants,
    board: b.board, extras: JSON.parse(b.extras), name: b.name, email: b.email,
    total: b.total, lines: JSON.parse(b.lines), created: b.created, cancelled: b.cancelled,
    freeUntil: quoteFreeUntil(b.checkin),
  };
}
const quoteFreeUntil = (checkin) => new Date(parseDay(checkin) - hotel.freeCancelDays * 86400000).toISOString().slice(0, 10);

// ---------- small helpers ----------
class Fail extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}

const hits = new Map();
function limit(req, bucket, max, windowMs) {
  const ip = req.socket.remoteAddress || "?";
  const key = bucket + ip;
  const now = Date.now();
  const h = hits.get(key);
  if (!h || now - h.start > windowMs) { hits.set(key, { start: now, n: 1 }); return; }
  if (++h.n > max) throw new Fail(429, "Too many tries. Wait a few minutes, or email us.");
}
setInterval(() => { const now = Date.now(); for (const [k, h] of hits) if (now - h.start > 3600000) hits.delete(k); }, 600000).unref();

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > 16384) throw new Fail(413, "That request is too large.");
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); }
  catch { throw new Fail(400, "That request could not be read."); }
}

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

const int = (v) => (v === undefined || v === null || v === "" ? NaN : Number(v));
function readStay(src) {
  const stay = {
    checkin: String(src.checkin ?? ""), checkout: String(src.checkout ?? ""),
    adults: int(src.adults), children: int(src.children ?? 0), infants: int(src.infants ?? 0),
  };
  const err = checkStay(stay);
  if (err) throw new Fail(400, err, "invalidStay");
  return stay;
}

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);

function readGuest(g = {}) {
  const guest = {
    name: clean(g.name, 80), email: clean(g.email, 120).toLowerCase(), phone: clean(g.phone, 25),
    country: clean(g.country, 56), arrival: clean(g.arrival, 5), notes: String(g.notes ?? "").trim().slice(0, 500),
  };
  const errors = {};
  if (guest.name.length < 2) errors.name = "Enter the name of the person staying.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(guest.email)) errors.email = "Enter an email like name@example.com.";
  if (!/^\+?[\d\s().-]{6,24}$/.test(guest.phone)) errors.phone = "Enter a phone number with the country code, like +44 7700 900123.";
  if (guest.country.length < 2) errors.country = "Choose your country.";
  if (guest.arrival && !/^([01]\d|2[0-3]):[0-5]\d$/.test(guest.arrival)) errors.arrival = "Use a time like 16:30.";
  if (Object.keys(errors).length) { const f = new Fail(400, "Check the highlighted fields.", "invalidGuest"); f.fields = errors; throw f; }
  return guest;
}

// ---------- API ----------
async function api(req, res, url) {
  const route = url.pathname.replace(/\/+$/, "");

  if (route === "/api/hotel" && req.method === "GET") {
    return send(res, 200, { today: todayInSpain() });
  }

  if (route === "/api/availability" && req.method === "GET") {
    limit(req, "a", 300, 600000);
    const stay = readStay(Object.fromEntries(url.searchParams));
    const rooms = hotel.rooms.map((r) => {
      const fit = checkFit(r, stay);
      const left = roomsLeft(r.id, stay.checkin, stay.checkout);
      const q = quote({ roomId: r.id, ...stay });
      return { id: r.id, left, fits: !fit, reason: fit, total: q.total, nights: q.nights };
    });
    return send(res, 200, { rooms, parkingLeft: parkingLeft(stay.checkin, stay.checkout) });
  }

  if (route === "/api/quote" && req.method === "POST") {
    const body = await readJson(req);
    const stay = readStay(body);
    const r = room(body.roomId);
    if (!r) throw new Fail(400, "Choose a room.", "unknownItem");
    const q = quote({ roomId: r.id, ...stay, board: body.board, extras: Array.isArray(body.extras) ? body.extras : [] });
    return send(res, 200, q);
  }

  if (route === "/api/bookings" && req.method === "POST") {
    limit(req, "b", 20, 3600000);
    const body = await readJson(req);
    const idem = clean(body.idempotencyKey, 64);
    if (idem.length < 16) throw new Fail(400, "Reload the page and try again.");
    const again = byIdem.get(idem);
    if (again) return send(res, 200, publicBooking(again)); // same request sent twice: same booking

    const stay = readStay(body);
    const r = room(body.roomId);
    if (!r) throw new Fail(400, "Choose a room.", "unknownItem");
    const fit = checkFit(r, stay);
    if (fit) throw new Fail(400, fit, "invalidStay");
    const board = hotel.boards.some((b) => b.id === body.board) ? body.board : null;
    if (!board) throw new Fail(400, "Choose a meal plan.", "unknownItem");
    const extras = [...new Set(Array.isArray(body.extras) ? body.extras.map(String) : [])];
    if (extras.some((id) => !hotel.extras.some((e) => e.id === id))) throw new Fail(400, "One of the extras is not offered.", "unknownItem");
    if (body.accepted !== true) throw new Fail(400, "Tick the box to accept the booking terms.", "terms");
    const guest = readGuest(body.guest);

    const q = quote({ roomId: r.id, ...stay, board, extras });
    if (typeof body.acceptedTotal === "number" && body.acceptedTotal !== q.total) {
      return send(res, 409, { code: "priceChanged", message: "The price has changed. Check the new total and confirm again.", quote: q });
    }
    // Everything below runs without awaiting, so no other booking can slip in between.
    if (roomsLeft(r.id, stay.checkin, stay.checkout) < 1) {
      throw new Fail(409, `${r.name} has just been booked for these dates. Choose another room or other dates.`, "unavailable");
    }
    if (extras.includes("parking") && parkingLeft(stay.checkin, stay.checkout) < 1) {
      throw new Fail(409, "The car park is full on these dates. Remove the parking space to continue.", "parkingFull");
    }
    const ref = newRef();
    insertBooking.run(
      ref, idem, new Date().toISOString(), r.id, stay.checkin, stay.checkout, stay.adults, stay.children, stay.infants,
      board, JSON.stringify(extras), guest.name, guest.email, guest.phone, guest.country, guest.arrival || null, guest.notes || null,
      q.total, JSON.stringify(q.lines),
    );
    console.log(`booked ${ref} ${r.id} ${stay.checkin}..${stay.checkout} ${q.total} EUR`);
    return send(res, 201, publicBooking(byRef.get(ref)));
  }

  if (route === "/api/bookings/lookup" && req.method === "POST") {
    limit(req, "l", 30, 600000);
    const body = await readJson(req);
    const b = byRef.get(clean(body.ref, 12).toUpperCase());
    if (!b || b.email !== clean(body.email, 120).toLowerCase()) {
      throw new Fail(404, "No booking matches that reference and email. Check both, they are in your confirmation.", "notFound");
    }
    return send(res, 200, publicBooking(b));
  }

  if (route === "/api/bookings/cancel" && req.method === "POST") {
    limit(req, "l", 30, 600000);
    const body = await readJson(req);
    const b = byRef.get(clean(body.ref, 12).toUpperCase());
    if (!b || b.email !== clean(body.email, 120).toLowerCase()) throw new Fail(404, "No booking matches that reference and email.", "notFound");
    if (b.status !== "confirmed") throw new Fail(409, "This booking is already cancelled.", "already");
    if (b.checkin <= todayInSpain()) throw new Fail(409, "Your stay has started, so it can't be cancelled online. Talk to reception.", "started");
    cancelStmt.run(new Date().toISOString(), b.ref);
    console.log(`cancelled ${b.ref}`);
    return send(res, 200, publicBooking(byRef.get(b.ref)));
  }

  if (route === "/api/admin/bookings" && req.method === "GET") {
    const given = (req.headers.authorization || "").replace(/^Bearer /, "");
    const ok = ADMIN_TOKEN && given.length === ADMIN_TOKEN.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(ADMIN_TOKEN));
    if (!ok) { limit(req, "x", 10, 600000); throw new Fail(401, ADMIN_TOKEN ? "Wrong staff key." : "Staff list is off. Start the server with ADMIN_TOKEN set."); }
    const from = url.searchParams.get("from") || todayInSpain();
    const rows = db.prepare("SELECT * FROM bookings WHERE checkout >= ? ORDER BY checkin, created").all(from);
    return send(res, 200, rows.map((b) => ({ ...publicBooking(b), phone: b.phone, country: b.country, arrival: b.arrival, notes: b.notes })));
  }

  throw new Fail(404, "Not found.");
}

// ---------- pages ----------
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json",
  ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml", ".webmanifest": "application/manifest+json",
};
const SECURITY = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
};
const CSP = "default-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

function serveStatic(req, res, url) {
  const dist = path.join(ROOT, "dist");
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith("/")) p += "index.html";
  if (!path.extname(p)) p += ".html";
  const file = path.join(dist, p);
  if (!file.startsWith(dist)) { res.writeHead(400); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) {
      return fs.readFile(path.join(dist, "404.html"), (e2, page) => {
        res.writeHead(404, { "content-type": TYPES[".html"], ...SECURITY, "content-security-policy": CSP });
        res.end(e2 ? "Not found" : page);
      });
    }
    const ext = path.extname(file);
    res.writeHead(200, {
      "content-type": TYPES[ext] || "application/octet-stream",
      "cache-control": p.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
      ...SECURITY,
      ...(ext === ".html" ? { "content-security-policy": CSP } : {}),
    });
    res.end(data);
  });
}

let vite;
if (!PROD) {
  const { createServer } = await import("vite");
  vite = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: "mpa" });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname.startsWith("/api/")) {
    try { await api(req, res, url); }
    catch (e) {
      if (e instanceof Fail) return send(res, e.status, { code: e.code || "error", message: e.message, fields: e.fields });
      console.error(e);
      send(res, 500, { code: "error", message: "Something went wrong on our side. Try again, or email us." });
    }
    return;
  }
  if (vite) {
    // Clean addresses in dev too: /book -> /book.html
    if (!path.extname(url.pathname) && url.pathname !== "/" && !url.pathname.startsWith("/@")) {
      const page = path.join(ROOT, url.pathname + ".html");
      if (fs.existsSync(page)) req.url = url.pathname + ".html" + url.search;
    }
    return vite.middlewares(req, res, () => { res.statusCode = 404; res.end("Not found"); });
  }
  serveStatic(req, res, url);
});

server.listen(PORT, () => {
  console.log(`${hotel.fullName}: http://localhost:${PORT}  (${PROD ? "production" : "dev"})`);
});
