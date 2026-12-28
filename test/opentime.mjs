// How long a big book takes to open, step by step. Builds a ~1200-page made-up book once (test/out/big.pdf), adds it,
// then opens it from Home a few times with timestamps patched into openBook.
// Usage: node test/opentime.mjs [webkit|chromium]
import { chromium, webkit, devices } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'test', 'out'); fs.mkdirSync(OUT, { recursive: true });
const BIG = path.join(OUT, 'big.pdf'), engine = process.argv[2] || 'webkit';
if (!fs.existsSync(BIG)) {
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const W = 'the a of and to in was she he it that as with for on her his at by from they but not had storm light spren shard plain bridge tower stone wind'.split(' ');
  const s = () => { const w = Array.from({ length: 8 + Math.floor(rnd() * 14) }, () => W[Math.floor(rnd() * W.length)]).join(' '); return w[0].toUpperCase() + w.slice(1) + '.'; };
  const p = () => `<p>${Array.from({ length: 3 + Math.floor(rnd() * 4) }, s).join(' ')}</p>`;
  const body = Array.from({ length: 110 }, (_, c) => `<h1 style="font-size:20pt;font-weight:normal;text-align:center;${c ? 'break-before:page;' : ''}margin:.6in 0 .3in">Chapter ${c + 1}</h1>` + Array.from({ length: 42 }, p).join('')).join('');
  const b = await chromium.launch(), pg = await b.newPage();
  await pg.setContent(`<!doctype html><meta charset="utf-8"><title>Big Book</title><style>body{margin:0;font:11pt/1.45 Georgia,serif}p{margin:0 0 .4em;text-indent:1.4em;text-align:justify}</style>${body}`);
  await pg.pdf({ path: BIG, width: '5in', height: '7.5in', margin: { top: '0.7in', bottom: '0.7in', left: '0.7in', right: '0.7in' } });
  await b.close();
}
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return res.writeHead(404).end();
  let body = fs.readFileSync(f);
  if (f.endsWith('index.html')) body = String(body).split('\r\n').join('\n')   // timestamps at each step of openBook
    .replace("async function openBook(id, push = true) {\n", "async function openBook(id, push = true) {\n  window.T = [['start', performance.now()]];\n")
    .replace("  status('');\n  if (sheet.open) sheet.close();", "  T.push(['read from storage', performance.now()]);\n  status('');\n  if (sheet.open) sheet.close();")
    .replace("  await render();\n  if (book !== b) return;\n  const at", "  T.push(['before render', performance.now()]);\n  await render();\n  T.push(['render', performance.now()]);\n  if (book !== b) return;\n  const at")
    .replace("    els = b.text.blocks.map((k, i) => {", "    T.push(['sizes etc', performance.now()]);\n    els = b.text.blocks.map((k, i) => {")
    .replace("  text.replaceChildren(...els);\n  renderEnd();\n  showPos();\n}", "  T.push(['made elements', performance.now()]);\n  text.replaceChildren(...els);\n  T.push(['attached', performance.now()]);\n  renderEnd();\n  showPos();\n  T.push(['showPos', performance.now()]);\n}")
    .replace("  at();\n  requestAnimationFrame(() => { if (book !== b) return; at(); showPos();", "  at();\n  T.push(['go to place', performance.now()]);\n  requestAnimationFrame(() => { if (book !== b) return; at(); showPos(); T.push(['first frame', performance.now()]);");
  res.writeHead(200, { 'content-type': { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png' }[path.extname(f)] || 'application/octet-stream' }); res.end(body);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const br = await (engine === 'webkit' ? webkit : chromium).launch();
const ctx = await br.newContext({ ...devices[engine === 'webkit' ? 'iPhone 13' : 'Pixel 7'], serviceWorkers: 'block' });
const page = await ctx.newPage();
const cdp = engine === 'chromium' && await ctx.newCDPSession(page);   // SLOW=6 makes this PC's CPU 6x slower, about an iPhone
if (cdp) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +(process.env.SLOW || 1) });
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.setInputFiles('#file', BIG);
const t0 = Date.now();
try { await page.waitForFunction(() => document.querySelector('#nowT')?.textContent === 'Big Book' && !JSON.parse(localStorage['folio-queue'] || '[]').length, null, { timeout: 1800000, polling: 2000 }); }
catch (e) { await page.screenshot({ path: path.join(OUT, 'opentime-fail.png') }); console.log('status:', await page.textContent('#status').catch(() => '')); throw e; }
console.log(`added in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
for (let k = 0; k < 3; k++) {
  await page.reload(); await page.waitForSelector('#nowGo');
  console.log('home:', await page.textContent('#nowT'), '|', await page.textContent('#nowWhere'), '|', await page.textContent('#peekCount'));
  await page.click('#nowGo');
  await page.waitForTimeout(3000); console.log('after click T:', await page.evaluate(() => typeof window.T), 'reader shown:', await page.evaluate(() => !document.querySelector('#reader').hidden), '|', await page.textContent('#status').catch(() => ''));
  try { await page.waitForFunction(() => window.T?.some(t => t[0] === 'first frame'), null, { timeout: 60000 }); } catch (e) { console.log('T so far:', JSON.stringify(await page.evaluate(() => window.T)), '| status:', await page.textContent('#status').catch(() => '')); throw e; }
  const T = await page.evaluate(() => window.T);
  console.log(T.slice(1).map((t, i) => `${t[0]} +${Math.round(t[1] - T[i][1])}`).join(' | '), `| total ${Math.round(T.at(-1)[1] - T[0][1])} ms`,
    '| blocks', await page.$$eval('#text > *', e => e.length));
  if (!k) { await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight * .6)); await page.waitForTimeout(1500); }
}
await br.close(); server.close();
