// Pictures that chat apps show for a shared gown link, saved to web/public/share.
// Needs Chrome, the site running on port 5175, and: npm i --no-save puppeteer-core
// Usage: node web/tools/make_share_images.mjs "C:/Program Files/Google/Chrome/Application/chrome.exe"
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const out = join(import.meta.dirname, '..', 'public', 'share');
mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.argv[2], args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.setViewport({ width: 1200, height: 630 });
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
await page.goto('http://localhost:5175/', { waitUntil: 'load' });
await page.waitForSelector('.curtain.gone');
await page.addStyleTag({ content: '.bar, .cities, .about, .controls { display: none !important; }' });
const ids = await page.evaluate(async () => (await import('/src/data.ts')).GOWNS.map((gown) => gown.id));
for (const id of ids) {
  // The site browses with the arrow keys, so the pictures come out in the same order.
  await pause(id === ids[0] ? 2500 : 4500);
  await page.screenshot({ path: join(out, `${id}.jpg`), type: 'jpeg', quality: 82 });
  await page.keyboard.press('ArrowLeft');
  console.log(id);
}
await browser.close();
