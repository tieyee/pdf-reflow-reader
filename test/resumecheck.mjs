// A big book reopened deep inside it lands on the same page, both when it first shows (window) and after the rest fills in.
// Needs test/out/big.pdf (made by opentime.mjs). Usage: node test/resumecheck.mjs [webkit|chromium]
import { chromium, webkit, devices } from 'playwright';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), BIG = path.join(ROOT, 'test', 'out', 'big.pdf'), engine = process.argv[2] || 'chromium';
const TY = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png' };
const server = http.createServer((q, r) => { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': TY[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const br = await (engine === 'webkit' ? webkit : chromium).launch(), ctx = await br.newContext({ ...devices[engine === 'webkit' ? 'iPhone 13' : 'Pixel 7'], serviceWorkers: 'block' }), page = await ctx.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.setInputFiles('#file', BIG);
await page.waitForFunction(() => document.querySelector('#nowT')?.textContent === 'Big Book' && !JSON.parse(localStorage['folio-queue'] || '[]').length, null, { timeout: 1800000, polling: 1000 });
await page.click('#nowGo'); await page.waitForSelector('#reader:not([hidden])'); await page.waitForTimeout(1500);
await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight * .6)); await page.waitForTimeout(1200);
const before = await page.textContent('#pos');
await page.reload(); await page.waitForSelector('#reader:not([hidden])');
const early = await page.waitForFunction(() => document.querySelector('#pos')?.textContent, null, { polling: 20 }).then(h => h.jsonValue());
await page.waitForTimeout(2500);
const late = await page.textContent('#pos'), n = await page.$$eval('#text > *', e => e.length);
console.log({ before, early, late, blocks: n });
const pg = s => +s.match(/p\. (\d+)/)[1];
if (Math.abs(pg(before) - pg(late)) > 1 || Math.abs(pg(before) - pg(early)) > 1 || n < 4000) { console.log('FAIL'); process.exitCode = 1; } else console.log('PASS');
await br.close(); server.close();
