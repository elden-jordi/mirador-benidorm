// Builds HTML from shared/hotel.json at build time, so pages work and read well
// before any JavaScript runs. Used by vite.config.js: write <!-- @rooms --> in a page.
import { hotel, euros } from "../shared/pricing.js";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const floors = (r) => (r.floors[0] === r.floors[1] ? `Floor ${r.floors[0]}` : `Floors ${r.floors[0]}–${r.floors[1]}`);
const from = (r) => Math.min(...Object.values(r.prices));

// Highest rooms first, like reading a building from the top.
const byHeight = [...hotel.rooms].sort((a, b) => b.floors[0] - a.floors[0] || a.id.localeCompare(b.id));

export const renderers = {
  floorlist: () => `
<ul class="floor-list" aria-label="Room types by floor">
  <li><button type="button" data-floor="roof" aria-pressed="false" aria-controls="room-detail">
    <span class="floors">Floor 25</span><span class="rname"><span class="swatch" style="background:#5FD0FF"></span>Roof pool and bar</span><span class="from">For all guests</span>
  </button></li>
${byHeight.map((r) => `  <li><button type="button" data-room="${r.id}" aria-pressed="${r.id === "sea"}" aria-controls="room-detail">
    <span class="floors">${floors(r)}</span><span class="rname"><span class="swatch" style="background:${r.color}"></span>${esc(r.name)}</span><span class="from">from ${euros(from(r))}</span>
  </button></li>`).join("\n")}
  <li><button type="button" data-floor="low" aria-pressed="false" aria-controls="room-detail">
    <span class="floors">Floors 0–1</span><span class="rname"><span class="swatch" style="background:#FFFFFF"></span>Lobby, restaurant, spa, gym</span><span class="from">For all guests</span>
  </button></li>
</ul>`,

  roomdetail: () => roomDetail(hotel.rooms.find((r) => r.id === "sea")),

  // The room data as JSON, for the room switcher, so the browser need not import the whole file.
  roomdata: () => `<script type="application/json" id="room-data">${JSON.stringify({
    rooms: Object.fromEntries(hotel.rooms.map((r) => [r.id, roomDetail(r)])),
    roof: floorDetail("roof"),
    low: floorDetail("low"),
  }).replace(/</g, "\\u003c")}</script>`,

  timetable: () => `
<table class="timetable">
  <caption class="visually-hidden">Hotel facilities, where they are and when they open</caption>
  <thead><tr><th scope="col">Place</th><th scope="col">Floor</th><th scope="col">Open</th><th scope="col">What it is</th></tr></thead>
  <tbody>
${hotel.facilities.map((f) => `    <tr>
      <th scope="row">${esc(f.name)}</th>
      <td class="where">${esc(f.where)}</td>
      <td class="when"><span class="hours">${esc(f.hours)}</span><p>${esc(f.season)}</p></td>
      <td class="desc"><p>${esc(f.detail)}</p></td>
    </tr>`).join("\n")}
  </tbody>
</table>`,

  faq: () => `<div class="faq">
${hotel.faq.map((f) => `  <details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join("\n")}
</div>`,

  faqschema: () => `<script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: hotel.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  })}</script>`,

  hotelschema: () => `<script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Hotel",
    name: hotel.fullName,
    address: { "@type": "PostalAddress", streetAddress: hotel.address.street, addressLocality: "Benidorm", postalCode: "03503", addressCountry: "ES" },
    geo: { "@type": "GeoCoordinates", latitude: hotel.address.lat, longitude: hotel.address.lng },
    email: hotel.contact.email,
    checkinTime: hotel.checkIn,
    checkoutTime: hotel.checkOut,
    petsAllowed: false,
    priceRange: `${euros(Math.min(...hotel.rooms.map(from)))}+`,
  })}</script>`,
};

function seasonRows(r) {
  return ["low", "mid", "high"].map((s) => `<tr><td>${hotel.seasonNames[s]}</td><td>${euros(r.prices[s])}</td></tr>`).join("");
}

function roomDetail(r) {
  return `
<p class="floors-line">${floors(r)}</p>
<h3 id="room-title">${esc(r.name)}</h3>
<p>${esc(r.summary)}</p>
<dl class="facts">
  <div><dt>Size</dt><dd>${r.size} m²</dd></div>
  <div><dt>Sleeps</dt><dd>${r.maxGuests === r.maxAdults ? `Up to ${r.maxGuests}` : `${r.maxAdults} adults, or ${r.maxGuests} with children`}</dd></div>
  <div><dt>View</dt><dd>${esc(r.view)}</dd></div>
</dl>
<p><strong>Beds:</strong> ${esc(r.beds)}</p>
<ul class="features">${r.features.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
<table class="season-table">
  <caption class="visually-hidden">Price per night for two adults, by season</caption>
  <thead><tr><th scope="col">Season</th><th scope="col">Per night, 2 adults</th></tr></thead>
  <tbody>${seasonRows(r)}</tbody>
</table>
<div class="actions">
  <a class="btn" href="/book?room=${r.id}">Check dates for this room</a>
</div>`;
}

function floorDetail(which) {
  if (which === "roof") {
    const f = hotel.facilities[0];
    return `
<p class="floors-line">Floor 25</p>
<h3 id="room-title">Roof pool and bar</h3>
<p>${esc(f.detail)}</p>
<dl class="facts"><div><dt>Open</dt><dd>${esc(f.hours)}</dd></div><div><dt>Season</dt><dd>${esc(f.season)}</dd></div><div><dt>Who</dt><dd>Every guest, free</dd></div></dl>
<div class="actions"><a class="btn ghost" href="#hotel">See everything at the hotel</a></div>`;
  }
  return `
<p class="floors-line">Floors 0–1</p>
<h3 id="room-title">Lobby, restaurant, spa and gym</h3>
<p>Reception is open day and night. The garden pool and kids' club are on the ground floor, the restaurant, spa and gym one floor up.</p>
<dl class="facts"><div><dt>Reception</dt><dd>24 hours</dd></div><div><dt>Breakfast</dt><dd>7:30 to 10:30</dd></div><div><dt>Gym</dt><dd>24 hours</dd></div></dl>
<div class="actions"><a class="btn ghost" href="#hotel">See opening times</a></div>`;
}

// A drawn map of the bay. Not to scale: it shows where things are, the buttons give the directions.
const PINS = [
  { id: "hotel", x: 520, y: 248, name: "Mirador 37", info: "You are here. Levante beach is across the road.", hotel: true, label: ["Mirador 37", 24, -14, "start"] },
  { id: "levante", x: 560, y: 292, name: "Levante beach", info: "1 minute on foot." },
  { id: "oldtown", x: 352, y: 300, name: "Old town and Balcón del Mediterráneo", info: "1.5 km, 20 minutes on foot along the seafront.", label: ["Old town", -6, -22, "middle"] },
  { id: "malpas", x: 392, y: 318, name: "Mal Pas beach", info: "1.4 km, 18 minutes on foot.", label: ["Mal Pas", 4, 32, "middle"] },
  { id: "port", x: 318, y: 322, name: "Port, boats to the island", info: "1.7 km, 22 minutes on foot.", label: ["Port", -20, 24, "end"] },
  { id: "poniente", x: 180, y: 268, name: "Poniente beach", info: "2.6 km, 35 minutes on foot or 10 by taxi." },
  { id: "island", x: 455, y: 452, name: "Benidorm Island", info: "About 15 minutes by boat from the port.", label: ["Benidorm Island", 22, 5, "start"] },
  { id: "helada", x: 712, y: 318, name: "Sierra Helada natural park", info: "Path from Rincón de Loix, 30 minutes on foot." },
  { id: "parks", x: 652, y: 188, name: "Aqualandia and Mundomar", info: "1.9 km, 25 minutes on foot.", label: ["Aqualandia", 20, 5, "start"] },
  { id: "bus", x: 450, y: 150, name: "Bus station", info: "1.5 km. Buses to Alicante airport and Valencia.", label: ["Bus station", 20, 5, "start"] },
  { id: "tram", x: 330, y: 92, name: "TRAM Benidorm Intermodal", info: "2.5 km, 8 minutes by taxi. Lines to Alicante and Altea.", label: ["TRAM", 20, 5, "start"] },
];

renderers.map = () => `
<svg viewBox="0 0 800 520" role="group" aria-label="Map of Benidorm bay with places to visit. Not to scale.">
  <defs>
    <pattern id="waves" width="28" height="12" patternUnits="userSpaceOnUse"><path d="M0 8 q7 -6 14 0 t14 0" fill="none" stroke="#3f5fc4" stroke-width="1.2" opacity=".45"/></pattern>
  </defs>
  <rect width="800" height="520" fill="#1636A8"/>
  <rect width="800" height="520" fill="url(#waves)"/>
  <path d="M0 0 H800 V420 L760 392 L732 352 L694 326 L664 300 L640 286 C 600 300 540 300 470 290 C 430 284 410 300 400 312 L 378 330 L 360 340 L 340 336 L 330 326 C 300 320 260 300 200 284 C 140 270 90 278 60 300 L 30 316 L 0 312 Z" fill="#EAF1F7"/>
  <path d="M640 286 L664 300 L694 326 L732 352 L760 392 L800 420 V230 C 760 230 720 250 690 262 Z" fill="#C9D9E8"/>
  <path d="M640 286 C 600 300 540 300 470 290 C 430 284 410 300 400 312" fill="none" stroke="#FFB400" stroke-width="7" stroke-linecap="round"/>
  <path d="M330 326 C 300 320 260 300 200 284 C 140 270 90 278 60 300" fill="none" stroke="#FFB400" stroke-width="7" stroke-linecap="round"/>
  <path d="M0 210 C 200 200 320 230 470 240 C 560 246 620 240 690 220" fill="none" stroke="#fff" stroke-width="5"/>
  <path d="M120 0 C 200 90 300 120 460 120 S 700 100 800 60" fill="none" stroke="#fff" stroke-width="9"/>
  <text x="560" y="98" font-size="13" fill="#3b4566" font-family="sans-serif">N-332</text>
  <path d="M430 470 L 470 436 L 492 462 Z" fill="#C9D9E8"/>
  <text x="40" y="480" font-size="15" fill="#fff" font-family="sans-serif" font-weight="700">Mediterranean Sea</text>
  <g font-family="sans-serif" font-size="12" fill="#3b4566">
    <text x="210" y="236">Poniente</text><text x="590" y="226">Levante</text><text x="700" y="280">Sierra Helada</text><text x="40" y="40">To Terra Mítica and Terra Natura</text>
  </g>
  <path d="M30 52 l -12 -6 l 12 -6" fill="none" stroke="#3b4566" stroke-width="2"/>
  <text x="760" y="40" font-size="16" font-weight="700" fill="#0E1A3D" font-family="sans-serif">N</text>
  <path d="M766 46 v24 M760 54 l6 -8 l6 8" stroke="#0E1A3D" stroke-width="2" fill="none"/>
${PINS.map((p) => `  <g class="map-pin" role="button" tabindex="0" aria-pressed="${p.hotel === true}" data-pin="${p.id}" data-name="${esc(p.name)}" data-info="${esc(p.info)}" aria-label="${esc(p.name)}">
    <circle class="hit" cx="${p.x}" cy="${p.y}" r="${p.hotel ? 18 : 14}" fill="${p.hotel ? "#C42760" : "#fff"}" stroke="${p.hotel ? "#fff" : "#0E1A3D"}" stroke-width="2"/>
    <circle class="dot" cx="${p.x}" cy="${p.y}" r="${p.hotel ? 7 : 5}" fill="${p.hotel ? "#fff" : "#1636A8"}"/>
    ${p.label ? `<text class="map-label${p.y > 330 ? " sea" : ""}" x="${p.x + p.label[1]}" y="${p.y + p.label[2]}" text-anchor="${p.label[3]}" aria-hidden="true">${esc(p.label[0])}</text>` : ""}
  </g>`).join("\n")}
</svg>`;
