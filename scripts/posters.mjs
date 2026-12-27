// Draws the still pictures shown before (or instead of) the 3D views.
// Run the site first (npm run dev or npm start), then: npm run posters [-- http://localhost:5173]
import { chromium } from "playwright-core";
import fs from "node:fs";

const base = process.argv[2] || "http://localhost:5173";
const chrome = process.env.CHROME || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: chrome, args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

async function shoot(sky, file) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("m37-3d", "on"));
  await page.goto(base + "/");
  await page.addStyleTag({ content: "#bay-stage{height:1000px!important} .sky-control,.hero-hint,.three-toggle,.hero-card,.demo-bar{visibility:hidden!important}" });
  await page.waitForSelector("#bay-stage canvas");
  await page.waitForFunction(() => document.getElementById("bay-poster").hidden);
  if (sky !== "sunset") await page.click(`input[value="${sky}"]`, { force: true });
  await page.waitForTimeout(1200);
  await page.locator("#bay-stage").screenshot({ path: file, type: "jpeg", quality: 78 });
  await page.close();
}

await shoot("sunset", "public/posters/hero-sunset.jpg");

const page = await browser.newPage({ viewport: { width: 1400, height: 1200 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
await page.addInitScript(() => localStorage.setItem("m37-3d", "on"));
await page.goto(base + "/#rooms");
await page.addStyleTag({ content: "#tower-stage ~ div{display:none!important} #tower-stage{width:800px!important;height:1000px!important;aspect-ratio:auto!important;position:relative!important;top:0!important} .stage-note{visibility:hidden}" });
await page.locator("#tower-stage").scrollIntoViewIfNeeded();
await page.waitForSelector("#tower-stage canvas");
await page.waitForFunction(() => document.getElementById("tower-poster").hidden);
await page.waitForTimeout(1500);
await page.locator("#tower-stage").screenshot({ path: "public/posters/tower.jpg", type: "jpeg", quality: 80 });
await browser.close();
console.log("posters written to public/posters");
