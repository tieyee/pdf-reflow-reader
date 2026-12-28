// Text size stress check: open the long test book, then change the size the way a thumb does (drag the slider
// through every step, tap A+/A- quickly). Reports how long each change blocks the page, errors and crashes,
// and whether the reader stayed on the same paragraph. Usage: node test/sizecheck.mjs [pdf] [webkit|chromium]
import { chromium, webkit, devices } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PDF = process.argv[2] || path.join(ROOT, 'test-pdfs', 'acotar.pdf'), ENGINE = process.argv[3] || 'webkit';
const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/manifest+json', '.png': 'image/png', '.mjs': 'text/javascript', '.js': 'text/javascript', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await (ENGINE === 'chromium' ? chromium : webkit).launch();
const ctx = await browser.newContext({ ...devices[ENGINE === 'chromium' ? 'Pixel 7' : 'iPhone 13'] });
const page = await ctx.newPage(), errors = [];
let crashed = false;
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('crash', () => { crashed = true; });
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.setInputFiles('#file', PDF);
await page.waitForSelector('#nowGo', { timeout: 180000 });
await page.$eval('#nowGo', e => e.click());
await page.waitForSelector('#text > *');
// Text sheet first, then the middle of the book: Windows WebKit drops the scroll when the sheet opens.
await page.$eval('#setBtn', e => e.click());
await page.waitForTimeout(300);
await page.evaluate(() => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * 0.5));
await page.waitForTimeout(600);
const top = () => page.evaluate(() => [...document.querySelectorAll('#text > *')].findIndex(e => e.getBoundingClientRect().bottom > 80));
const blocks = await page.$$eval('#text > *', e => e.length), top0 = await top();

// Time from a change until the page can draw again (layout and scrolling included).
const timed = body => page.evaluate(async body => {
  const t = performance.now();
  new Function(body)();
  await new Promise(r => requestAnimationFrame(() => setTimeout(r)));
  return Math.round(performance.now() - t);
}, body);
const drag = [];
for (const v of [19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18])
  drag.push(await timed(`const s = document.querySelector('#s-size'); s.value = ${v}; s.dispatchEvent(new Event('input'));`));
// Letting go of the slider lays the whole book out once at the new size.
const release = await timed("document.querySelector('#s-size').dispatchEvent(new Event('change'));");
const taps = [];
for (const id of ['s-up', 's-up', 's-up', 's-dn', 's-dn', 's-dn']) taps.push(await timed(`document.querySelector('#${id}').click();`));
// A real drag fires input events faster than the page can lay out: send 30 without waiting.
const burst = await page.evaluate(async () => {
  const s = document.querySelector('#s-size'), t = performance.now();
  for (let k = 0; k < 30; k++) { s.value = 14 + (k % 15); s.dispatchEvent(new Event('input')); }
  await new Promise(r => requestAnimationFrame(() => setTimeout(r)));
  return Math.round(performance.now() - t);
});
await page.$eval('#s-size', s => { s.value = 18; s.dispatchEvent(new Event('input')); s.dispatchEvent(new Event('change')); });
await page.waitForTimeout(800);
const top1 = await top(), stats = a => `median ${a.slice().sort((x, y) => x - y)[a.length >> 1]} ms, worst ${Math.max(...a)} ms`;
console.log(`${ENGINE}, ${path.basename(PDF)}, ${blocks} blocks`);
console.log(`slider steps:  ${stats(drag)}`);
console.log(`letting go:    ${release} ms`);
console.log(`A+/A- taps:    ${stats(taps)}`);
console.log(`30-step burst: ${burst} ms`);
console.log(`same paragraph after: ${Math.abs(top1 - top0) <= 1 ? 'yes' : `no (${top0} -> ${top1})`}`);
console.log(`errors: ${errors.length ? errors.join(' | ') : 'none'}; crashed: ${crashed}`);
await browser.close(); server.close();
