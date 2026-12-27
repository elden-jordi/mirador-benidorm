import { menu } from "./forms";
import { hotel, euros, prettyDay, todayInSpain } from "../shared/pricing.js";

menu();
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
type Booking = {
  ref: string; status: string; roomName: string; checkin: string; checkout: string; adults: number; children: number; infants: number;
  total: number; lines: { label: string; amount: number }[]; name: string; email: string; freeUntil: string; cancelled: string | null;
};

const refEl = $<HTMLInputElement>("#ref"), emailEl = $<HTMLInputElement>("#email");
refEl.value = new URLSearchParams(location.search).get("ref") ?? "";
let current: Booking | null = null;

async function post(url: string, body: unknown) {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message);
    return data;
  } catch (e) {
    throw e instanceof TypeError ? new Error("No connection. Check your internet and try again.") : e;
  }
}

$("#lookup").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("#lookup-error");
  err.hidden = true;
  if (!refEl.value.trim() || !emailEl.value.trim()) {
    err.textContent = "Enter both the reference and the email.";
    err.hidden = false;
    (refEl.value.trim() ? emailEl : refEl).focus();
    return;
  }
  try {
    show(await post("/api/bookings/lookup", { ref: refEl.value.trim(), email: emailEl.value.trim() }));
  } catch (x) {
    err.textContent = (x as Error).message;
    err.hidden = false;
    $("#result").hidden = true;
  }
});

function show(b: Booking) {
  current = b;
  const box = $("#result");
  box.hidden = false;
  const cancelled = b.status === "cancelled";
  $("#result-title").textContent = cancelled ? `Booking ${b.ref} is cancelled` : `Booking ${b.ref}`;
  const who = [`${b.adults} ${b.adults === 1 ? "adult" : "adults"}`];
  if (b.children) who.push(`${b.children} ${b.children === 1 ? "child" : "children"}`);
  if (b.infants) who.push(`${b.infants} baby`);
  $("#result-body").innerHTML = `
    ${cancelled ? `<p class="alert info">Cancelled on ${prettyDay(b.cancelled!.slice(0, 10))}. Nothing more to do.</p>` : ""}
    <dl class="summary-dl">
      <div><dt>Name</dt><dd data-k="name"></dd></div>
      <div><dt>Room</dt><dd>${b.roomName}</dd></div>
      <div><dt>Arrive</dt><dd>${prettyDay(b.checkin)}, from ${hotel.checkIn}</dd></div>
      <div><dt>Leave</dt><dd>${prettyDay(b.checkout)}, by ${hotel.checkOut}</dd></div>
      <div><dt>Guests</dt><dd>${who.join(", ")}</dd></div>
      ${b.lines.map((l) => `<div><dt>${l.label}</dt><dd>${euros(l.amount)}</dd></div>`).join("")}
      <div><dt>Total, paid at the hotel</dt><dd>${euros(b.total)}</dd></div>
    </dl>`;
  box.querySelector('[data-k="name"]')!.textContent = b.name;

  const today = todayInSpain();
  const canCancel = !cancelled && b.checkin > today;
  $("#cancel-box").hidden = !canCancel;
  $("#cancel-confirm").hidden = true;
  $("#cancel-ask").hidden = false;
  $("#cancel-error").hidden = true;
  if (canCancel) {
    $("#cancel-terms").textContent = today <= b.freeUntil
      ? `Cancelling is free until ${prettyDay(b.freeUntil, { day: "numeric", month: "long" })}.`
      : `The free cancellation ended on ${prettyDay(b.freeUntil, { day: "numeric", month: "long" })}. If you cancel now, the first night is charged.`;
  }
  $("#result-title").focus();
}

$("#cancel-ask").addEventListener("click", () => {
  $("#cancel-confirm").hidden = false;
  $("#cancel-ask").hidden = true;
  $("#cancel-no").focus();
});
$("#cancel-no").addEventListener("click", () => {
  $("#cancel-confirm").hidden = true;
  $("#cancel-ask").hidden = false;
  $("#cancel-ask").focus();
});
$("#cancel-yes").addEventListener("click", async () => {
  if (!current) return;
  const btn = $<HTMLButtonElement>("#cancel-yes");
  btn.disabled = true;
  try {
    show(await post("/api/bookings/cancel", { ref: current.ref, email: emailEl.value.trim() }));
  } catch (x) {
    const e = $("#cancel-error");
    e.textContent = (x as Error).message;
    e.hidden = false;
  } finally {
    btn.disabled = false;
  }
});
