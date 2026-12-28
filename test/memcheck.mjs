// Memory check for adding a book: adds the given PDF in WebKit (iPhone's engine) or Chromium and reports the browser's peak memory (Windows).
// A scanned or picture-heavy book should not need much more than a text one.
// Usage: node test/memcheck.mjs <file.pdf>... [webkit|chromium]
import pw from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : /\.m?js$/.test(f) ? 'text/javascript' : 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const mb = () => +execSync(`powershell -NoProfile -Command "(Get-Process | ? Path -like '*ms-playwright*' | Measure-Object WorkingSet64 -Sum).Sum/1MB"`).toString().trim();

const browser = await pw[process.argv.find(a => !a.endsWith('.pdf') && a in pw) || 'webkit'].launch(), page = await browser.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.waitForTimeout(1500);
const base = mb();
await page.setInputFiles('#file', process.argv.slice(2).filter(a => a.endsWith('.pdf')));
let peak = base;
for (let t = 0; t < 600; t++) {
  peak = Math.max(peak, mb());
  const s = await page.textContent('#status').catch(() => '');
  if (/is ready|added\.|Couldn't/.test(s)) { console.log('status:', s.trim().slice(0, 100)); break; }
  await page.waitForTimeout(500);
}
console.log(`idle ${Math.round(base)} MB, peak ${Math.round(peak)} MB, growth ${Math.round(peak - base)} MB`);
await browser.close(); server.close();
