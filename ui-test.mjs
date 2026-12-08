// Headless Chrome run of the real page. Used by CI; needs `npm i playwright` and a server on :8000.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto("http://localhost:8000/");
await page.uncheck("#voice");

const say = async (text) => { await page.fill("#say", text); await page.click("#send"); };
const text = (sel) => page.textContent(sel);

// Incident: ring, answer, decide, read back, confirm.
await page.click("#start-incident");
await page.click("#answer", { timeout: 15000 });
for (const line of ["yes", "yes", "yes", "no", "15"]) await say(line);
assert.match(await text("#transcript"), /Nothing has run yet/);
assert.match(await text("#audit"), /None/);
await say("yes");
assert.match(await text("#audit"), /None/);
await say("confirm");
assert.match(await text("#audit"), /SIMULATED deploy\.rollback/);
assert.match(await text("#status"), /executed/);
assert.equal(await page.isDisabled("#say"), true);

// Prospect: place, answer, hand off, check the log.
await page.click("#tab-prospect");
await page.click("#profile button");
await page.click("#answer");
for (const line of ["yes", "yes", "yes", "yes"]) await say(line);
assert.match(await text("#calllog"), /"outcome": "handoff"/);

// Narrow screen has no sideways scroll.
await page.setViewportSize({ width: 375, height: 800 });
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

assert.deepEqual(errors, []);
await browser.close();
console.log("UI run passed");
