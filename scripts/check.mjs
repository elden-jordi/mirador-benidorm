// Tests a running site in Chrome: a full booking on a phone, lookup, cancel,
// the staff list, accessibility (axe) on every page, and console errors.
//   npm start   (in another window, with ADMIN_TOKEN set to test the staff list)
//   npm run check [-- http://localhost:5173]
import { chromium } from "playwright-core";
import fs from "node:fs";
import { createRequire } from "node:module";

const base = process.argv[2] || "http://localhost:5173";
const staffKey = process.env.ADMIN_TOKEN;
const axeSource = fs.readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const chrome = process.env.CHROME || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: chrome, args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
let failed = 0;
const fail = (m) => { failed++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);

// ---------- booking on a phone ----------
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const t0 = Date.now();
  await page.goto(base + "/");
  const inDate = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
  await page.fill("#qs-in", inDate);
  await page.dispatchEvent("#qs-in", "change");
  await page.click("[data-guests] > button");
  await page.click('[data-key="children"] button[data-step="1"]');
  await page.click("[data-close]");
  await page.click('#quick-search button[type="submit"]');
  await page.waitForSelector('input[name="room"]');
  const disabledCity = await page.isDisabled('input[value="city"]');
  disabledCity ? ok("city double is refused for 2 adults + 1 child") : fail("city double should not fit 3 people");
  await page.check('input[value="sea"]');
  await page.click('button[data-next="3"]');
  await page.check('input[value="half"]');
  await page.check('input[value="parking"]');
  await page.click('button[data-next="4"]');
  await page.click("#confirm");
  (await page.isVisible("#g-name-err")) ? ok("empty details are caught") : fail("empty details not caught");
  await page.fill("#g-name", "Test Guest");
  await page.fill("#g-email", "test@example.com");
  await page.fill("#g-phone", "+44 7700 900123");
  await page.selectOption("#g-country", "United Kingdom");
  await page.check("#g-terms");
  const shownTotal = await page.textContent("#sum-total");
  await page.click("#confirm");
  await page.waitForSelector("#done:not([hidden])");
  const ref = (await page.textContent("#done-ref")).trim();
  /^M37-[A-Z2-9]{6}$/.test(ref) ? ok(`booked ${ref}, total ${shownTotal}, in ${((Date.now() - t0) / 1000).toFixed(1)} s`) : fail("no reference shown");

  // lookup and cancel
  await page.click("#done-manage");
  await page.fill("#email", "test@example.com");
  await page.click('#lookup button[type="submit"]');
  await page.waitForSelector("#result:not([hidden])");
  const body = await page.textContent("#result-body");
  body.includes("Half board") && body.includes("Parking") ? ok("lookup shows the booking") : fail("lookup content wrong");
  await page.click("#cancel-ask");
  await page.click("#cancel-yes");
  await page.waitForFunction(() => document.getElementById("result-title").textContent.includes("cancelled"));
  ok("cancelled online");
  errors.length ? fail("console errors: " + errors.join(" | ")) : ok("no console errors in booking flow");
  await page.close();
}

// ---------- wrong lookup ----------
{
  const res = await fetch(base + "/api/bookings/lookup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ref: "M37-AAAAAA", email: "x@example.com" }) });
  res.status === 404 ? ok("unknown booking gives a clear 404") : fail("lookup of unknown booking returned " + res.status);
}

// ---------- staff list ----------
if (staffKey) {
  const res = await fetch(base + "/api/admin/bookings", { headers: { authorization: "Bearer " + staffKey } });
  const rows = await res.json();
  res.ok && rows.length ? ok(`staff list shows ${rows.length} bookings`) : fail("staff list empty or refused");
  const bad = await fetch(base + "/api/admin/bookings", { headers: { authorization: "Bearer wrong" } });
  bad.status === 401 ? ok("staff list refuses a wrong key") : fail("staff list accepted a wrong key");
}

// ---------- accessibility on every page, phone and desktop ----------
for (const vp of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  for (const path of ["/", "/book", "/manage", "/legal", "/staff", "/no-such-page"]) {
    const page = await browser.newPage({ viewport: vp, bypassCSP: true });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base + path);
    await page.waitForTimeout(800);
    await page.addScriptTag({ content: axeSource });
    const r = await page.evaluate(async () => (await window.axe.run(document, { resultTypes: ["violations"] })).violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0].target}`));
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    const label = `${path} at ${vp.width}px`;
    r.length ? fail(`${label} axe: ${r.join("; ")}`) : ok(`${label}: no axe problems`);
    if (wide) fail(`${label}: page scrolls sideways`);
    if (errors.length) fail(`${label}: ${errors.join(" | ")}`);
    await page.close();
  }
}

await browser.close();
console.log(failed ? `\n${failed} problem(s)` : "\nall good");
process.exit(failed ? 1 : 0);
