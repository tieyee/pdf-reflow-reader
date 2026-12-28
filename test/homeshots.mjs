// Home on an iPhone-sized WebKit page: current glow vs proposed, dark and light. Made-up books and covers only.
import { webkit, chromium, devices } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.argv[2]), OUT = process.argv[3], VARIANT = process.argv[4] || 'now';
fs.mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/manifest+json', '.png': 'image/png', '.mjs': 'text/javascript', '.js': 'text/javascript', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const APP = `http://127.0.0.1:${server.address().port}/`;

const TITLES = ['Small Hours', 'The Glass Orchard', 'Notes on Rivers'];
const gen = await chromium.launch(), gp = await gen.newPage(), files = [];
for (const t of TITLES) {
  let body = '';
  for (let k = 0; k < 40; k++) body += `<p>The lantern keeper walked the narrow road at night, and the river carried the light down past the stone houses. ${k}</p>`;
  await gp.setContent(`<!doctype html><title>${t}</title><h1>Chapter One</h1>${body}`);
  const f = path.join(OUT, t.replace(/\W+/g, '-') + '.pdf');
  await gp.pdf({ path: f, width: '5in', height: '7.5in' }); files.push(f);
}
await gen.close();

const browser = await webkit.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 763 } });
const page = await ctx.newPage();
page.on('pageerror', e => console.log('pageerror', e.message));
await page.goto(APP);
await page.setInputFiles('#file', files);
await page.waitForFunction(n => document.querySelector('#status')?.textContent.includes(n + ' books added'), files.length, { timeout: 120000 });
// Painted made-up covers: "Small Hours" a deep teal night with an orange moon (a wide 3:4 picture, to show it isn't
// cut off), "The Glass Orchard" green and gold (2:3). A yellow band sits on each bottom edge: cut off = gone.
await page.evaluate(() => new Promise(res => {
  const paint = (w, h, a, b, sun, title) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = sun; x.beginPath(); x.arc(w * .62, h * .42, w * .2, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.font = `600 ${w * .11}px Georgia`; x.textAlign = 'center'; x.fillText(title, w / 2, h * .16);
    x.fillStyle = '#ffffffcc'; x.font = `${w * .05}px Georgia`; x.fillText('MADE-UP AUTHOR', w / 2, h * .9);
    x.fillStyle = '#ffd84a'; x.fillRect(0, h - 10, w, 10);
    return new Promise(r => c.toBlob(b => b.arrayBuffer().then(r), 'image/jpeg', .9));
  };
  Promise.all([paint(360, 480, '#0d3b4a', '#062028', '#f08a3c', 'Small Hours'), paint(360, 540, '#2f5a2a', '#152a12', '#e2b84a', 'The Glass Orchard'), paint(360, 540, '#f3ead6', '#e9dcc0', '#d2452f', 'Notes on Rivers')]).then(([a, b, n]) => {
    const r = indexedDB.open('reflow', 2);
    r.onsuccess = () => {
      const db = r.result, t = db.transaction(['meta', 'covers'], 'readwrite'), o = t.objectStore('meta'), cv = t.objectStore('covers');
      o.getAll().onsuccess = e => {
        for (const m of e.target.result) {
          if (m.title === 'Small Hours') { cv.put(a, m.id); o.put({ ...m, art: true, pct: 41, page: 3, opened: Date.now(), author: 'Made-up Author', chap: 'Chapter one' }, m.id); }
          if (m.title === 'Notes on Rivers') { cv.put(n, m.id); o.put({ ...m, art: true, pct: 30, page: 2, opened: Date.now() + 9000, author: 'Made-up Author' }, m.id); }
          if (m.title === 'The Glass Orchard') { cv.put(b, m.id); o.put({ ...m, art: true, pct: 12, page: 1, opened: Date.now() - 5000, author: 'Made-up Author' }, m.id); }
        }
      };
      t.oncomplete = () => { db.close(); res(); };
    };
  });
}));
// Front book: the light one ("Notes on Rivers"), then the dark wide one ("Small Hours").
const front = t => page.evaluate(t => new Promise(res => { const r = indexedDB.open('reflow', 2); r.onsuccess = () => { const db = r.result, x = db.transaction('meta', 'readwrite'), o = x.objectStore('meta');
  o.getAll().onsuccess = e => { for (const m of e.target.result) if (m.title === t) o.put({ ...m, opened: Date.now() + 60000 }, m.id); }; x.oncomplete = () => { db.close(); res(); }; }; }), t);
for (const [book, tag] of [['Notes on Rivers', 'lightcover'], ['Small Hours', 'darkcover']]) {
  await front(book);
  for (const theme of ['dark', 'light']) {
    await page.emulateMedia({ colorScheme: theme });
    await page.reload(); await page.waitForSelector('#nowGo'); await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(OUT, `${VARIANT}-${tag}-${theme}.png`) });
  }
}
await browser.close(); server.close();
console.log('done', VARIANT);
