// Design-review captures with a lived-in library: eight generated books (made-up titles and text, no real books),
// two read partway, two collections, a bookmark. Writes to .impeccable/review/ (git-ignored).
// Usage: node test/capture.mjs
import { chromium, webkit, devices } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '.impeccable', 'review'), GEN = path.join(ROOT, 'test', 'out', 'gen');
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(GEN, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/manifest+json', '.png': 'image/png', '.mjs': 'text/javascript', '.js': 'text/javascript', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const APP = `http://127.0.0.1:${server.address().port}/`;

// ---- eight short generated books ----
const TITLES = ['The Last Train to Harrow', 'Small Hours', 'A Field Guide to Stone', 'Notes on Rivers', 'The Glass Orchard',
  'Habits of Quiet People', 'Winter in the Lantern House', 'How to Keep a Garden'];
let seed = 11;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)];
const W = ('the a of and to in was she he it that as with for on her his at by from they but not had lantern keeper river road ' +
  'village night stone houses wind rain streets candles window door light dark walked carried burned fell turned waited ' +
  'watched listened quietly slowly old cold long narrow small garden orchard winter train platform letter morning').split(' ');
const sentence = () => { const w = Array.from({ length: 6 + Math.floor(rnd() * 12) }, () => pick(W)).join(' '); return w[0].toUpperCase() + w.slice(1) + '.'; };
const para = () => Array.from({ length: 2 + Math.floor(rnd() * 4) }, sentence).join(' ');
const gen = await chromium.launch(), gp = await gen.newPage(), files = [];
for (const t of TITLES) {
  let body = '';
  for (const ch of ['One', 'Two', 'Three', 'Four']) { body += `<h1>Chapter ${ch}</h1>`; for (let k = 0; k < 14; k++) body += `<p>${para()}</p>`; }
  await gp.setContent(`<!doctype html><meta charset="utf-8"><title>${t}</title><style>body{margin:0;font:11pt/1.45 Georgia,serif}p{margin:0;text-indent:1.4em;text-align:justify}
    h1{font-size:20pt;font-weight:normal;text-align:center;break-before:page;margin:.8in 0 .4in}h1:first-child{break-before:auto}h1+p{text-indent:0}</style>${body}`);
  const f = path.join(GEN, 'review-' + t.toLowerCase().replace(/\W+/g, '-') + '.pdf');
  await gp.pdf({ path: f, width: '5in', height: '7.5in', margin: { top: '0.8in', bottom: '0.8in', left: '0.7in', right: '0.7in' } });
  files.push(f);
}
await gen.close();

async function stock(page) {
  await page.goto(APP);
  await page.setInputFiles('#file', files);
  await page.waitForFunction(n => document.querySelector('#status')?.textContent.includes(n + ' books added'), files.length, { timeout: 120000 });
  // Print-to-PDF can't set an author, so three of the made-up books get made-up authors straight in the library data.
  await page.evaluate(() => new Promise(res => {
    const r = indexedDB.open('reflow', 2);
    r.onsuccess = () => {
      const db = r.result, t = db.transaction('meta', 'readwrite'), o = t.objectStore('meta');
      const A = { 'The Last Train to Harrow': 'Mara Ellison', 'Notes on Rivers': 'Tomás Reyes', 'Habits of Quiet People': 'June Okafor' };
      o.getAll().onsuccess = e => { for (const m of e.target.result) if (A[m.title]) { m.author = A[m.title]; o.put(m, m.id); } };
      t.oncomplete = () => { db.close(); res(); };
    };
  }));
  await page.reload();
  await page.waitForSelector('#nowGo');
  // Read two books partway (the last one read becomes the resume card), bookmark one spot.
  const read = async (title, f, mark) => {
    await page.evaluate(t => { [...document.querySelectorAll('#lqList .open, .book')].find(b => (b.getAttribute('aria-label') || b.textContent).startsWith(t))?.click(); }, title);
    await page.waitForSelector('#reader:not([hidden]) #text > *');
    await page.evaluate(f => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * f), f);
    await page.waitForTimeout(600);
    if (mark) { await page.$eval('#markBtn', b => b.click()); await page.waitForTimeout(300); }
    await page.$eval('#back', b => b.click());
    await page.waitForSelector('#v-library:not([hidden])');
  };
  await page.$eval('#libSearch', b => b.click());
  await read('Notes on Rivers', 0.62, false);
  await page.$eval('#libSearch', b => b.click());
  await read('The Last Train to Harrow', 0.41, true);
  // Two collections through the book menu.
  const file = async (title, coll, create) => {
    await page.$eval('#libSearch', b => b.click());
    await page.fill('#lq', title.slice(0, 8));
    await page.waitForSelector('#lqList .brow');
    await page.$eval('#lqList .brow .icon-btn', b => b.click());
    await page.waitForSelector('#sheet[open] .act');
    if (create) { await page.locator('#sheet .act', { hasText: 'New collection' }).click(); await page.fill('#sheet input', coll); await page.press('#sheet input', 'Enter'); }
    else await page.locator('#sheet .act', { hasText: coll }).first().click();
    await page.waitForTimeout(250);
    await page.$eval('#lqCancel', b => b.click());
  };
  await file('The Last Train to Harrow', 'Fiction', true);
  for (const t of ['Small Hours', 'The Glass Orchard', 'Winter in the Lantern House']) await file(t, 'Fiction');
  await file('Habits of Quiet People', 'Self-improvement', true);
  for (const t of ['How to Keep a Garden', 'Notes on Rivers']) await file(t, 'Self-improvement');
  // Self-improvement lives on the Non-fiction side (new collections take the side being shown, Fiction here).
  await page.evaluate(() => new Promise(res => {
    const r = indexedDB.open('reflow', 2);
    r.onsuccess = () => { const db = r.result, t = db.transaction('shelves', 'readwrite'), o = t.objectStore('shelves');
      o.getAll().onsuccess = e => { for (const s of e.target.result) if (s.name === 'Self-improvement') o.put({ ...s, side: 'nonfiction' }, s.id); };
      t.oncomplete = () => { db.close(); res(); }; };
  }));
  await page.reload(); await page.waitForSelector('#nowGo');
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(400);
}

const shots = [];
async function run(engine, device, name) {
  const browser = await engine.launch(), ctx = await browser.newContext(device), page = await ctx.newPage();
  page.on('pageerror', e => console.log('pageerror', name, e.message));
  await stock(page);
  const shot = async (n, full = false) => { const f = path.join(OUT, `${name}${n}.png`); await page.screenshot({ path: f, fullPage: full }); shots.push(f); };
  await page.$eval('#status [aria-label=Dismiss]', b => b.click()).catch(() => {});
  await page.waitForTimeout(300);
  await shot('', true);
  if (name === 'mobile') {
    await page.$eval('#nowGo', b => b.click());
    await page.waitForSelector('#reader:not([hidden]) #text > *'); await page.waitForTimeout(800);
    await shot('-reader');
    await page.$eval('#setBtn', b => b.click()); await page.waitForTimeout(400); await shot('-text-sheet');
    await page.$eval('#tabPage', b => b.click()); await page.waitForTimeout(300); await shot('-text-sheet-page');
    await page.$eval('#tabText', b => b.click());
    await page.$eval('#rsetClose', b => b.click());
    await page.$eval('#gotoBtn', b => b.click()); await page.waitForTimeout(400); await shot('-go-to');
    await page.keyboard.press('Escape');
    await page.$eval('#back', b => b.click()); await page.waitForSelector('#v-library:not([hidden])'); await page.waitForTimeout(400);
    await page.$eval('#pickBtn', b => b.click()); await page.waitForTimeout(400); await shot('-pick');
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    await page.$eval('#allColls', b => b.click()); await page.waitForTimeout(400); await shot('-collections', true);
    await page.$eval('#collGrid .tile', b => b.click()); await page.waitForTimeout(500); await shot('-collection', true);
    await page.$eval('#shelfBack', b => b.click()); await page.waitForTimeout(300);
    await page.$eval('#collsBack', b => b.click()); await page.waitForTimeout(300);
    await page.$eval('#goSettings', b => b.click()); await page.waitForTimeout(400); await shot('-settings', true);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForTimeout(300); await shot('-settings-dark', true);
    await page.$eval('#setBack', b => b.click()); await page.waitForTimeout(500); await shot('-dark', true);
    await page.emulateMedia({ colorScheme: 'light' });
    // The Non-fiction side of Home.
    await page.$eval('#collSec [data-k=side] [data-v=nonfiction]', b => b.click()); await page.waitForTimeout(400); await shot('-nonfiction');
    await page.$eval('#collSec [data-k=side] [data-v=fiction]', b => b.click());
  } else {
    await page.$eval('#nowGo', b => b.click());
    await page.waitForSelector('#reader:not([hidden]) #text > *'); await page.waitForTimeout(800);
    await shot('-reader');
  }
  await browser.close();
}
await run(webkit, { ...devices['iPhone 13'], viewport: { width: 390, height: 763 } }, 'mobile');
await run(chromium, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, 'desktop');
server.close();
console.log(shots.map(s => path.relative(ROOT, s)).join('\n'));
