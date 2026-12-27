import { menu } from "./forms";
import { euros, todayInSpain } from "../shared/pricing.js";

menu();
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
$<HTMLInputElement>("#from").value = todayInSpain();

$("#staff-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("#staff-error");
  err.hidden = true;
  const res = await fetch("/api/admin/bookings?from=" + encodeURIComponent($<HTMLInputElement>("#from").value), {
    headers: { authorization: "Bearer " + $<HTMLInputElement>("#token").value },
  }).catch(() => null);
  const data = res ? await res.json() : { message: "No connection." };
  if (!res || !res.ok) { err.textContent = data.message; err.hidden = false; return; }
  type Row = Record<string, unknown> & { status: string; extras: string[]; total: number };
  const rows = data as Row[];
  $("#staff-list").innerHTML = rows.length ? `
    <p>${rows.filter((r) => r.status === "confirmed").length} confirmed, ${rows.filter((r) => r.status !== "confirmed").length} cancelled.</p>
    <table class="staff-table">
      <thead><tr><th>Ref</th><th>Arrive</th><th>Leave</th><th>Room</th><th>Guests</th><th>Meals, extras</th><th>Name</th><th>Contact</th><th>Arrival</th><th>Notes</th><th>Total</th></tr></thead>
      <tbody>${rows.map((r) => `<tr class="${r.status === "cancelled" ? "cancelled" : ""}">
        <td>${esc(r.ref)}${r.status === "cancelled" ? "<br>cancelled" : ""}</td><td>${esc(r.checkin)}</td><td>${esc(r.checkout)}</td><td>${esc(r.roomName)}</td>
        <td>${esc(r.adults)}A ${esc(r.children)}C ${esc(r.infants)}B</td><td>${esc(r.board)}${r.extras.length ? ", " + esc(r.extras.join(", ")) : ""}</td>
        <td>${esc(r.name)}<br>${esc(r.country)}</td><td>${esc(r.email)}<br>${esc(r.phone)}</td><td>${esc(r.arrival)}</td><td>${esc(r.notes)}</td><td>${euros(r.total)}</td>
      </tr>`).join("")}</tbody>
    </table>` : "<p>No bookings from that date.</p>";
});
