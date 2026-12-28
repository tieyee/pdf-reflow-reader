// End-to-end check. Opens every PDF in test-pdfs/ plus three generated PDFs whose correct paragraphs are known
// (a novel-style book, a block-paragraph report, an image-only scan) in the real app, on a phone-sized
// Chromium (Android Chrome) and WebKit (iPhone Safari's engine). Screenshots go to test/out/<pdf>-<engine>/,
// then a pass/fail table is printed. Each run ends offline (reload, open the book, Page view) and with the close/reopen rule.
// Usage: node test/run.mjs [chromium] [webkit]
import { chromium, webkit, devices } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'test', 'out');
const ENGINES = process.argv.length > 2 ? process.argv.slice(2) : ['chromium', 'webkit'];
const DEVICE = { chromium: 'Pixel 7', webkit: 'iPhone 13' };

// ---- static server for the app ----
const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/manifest+json', '.png': 'image/png', '.mjs': 'text/javascript', '.js': 'text/javascript', '.woff2': 'font/woff2' };
// down = true makes every request fail at the network level, like having no connection. (Playwright's
// setOffline can't be used: in WebKit it fails page loads before the service worker gets to answer them.)
let down = false;
const server = http.createServer((req, res) => {
  if (down) return req.socket.destroy();
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const APP = `http://127.0.0.1:${server.address().port}/`;

// ---- synthetic PDFs with known paragraphs (made with Chromium's print-to-PDF) ----
let seed = 7;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const pick = a => a[Math.floor(rnd() * a.length)];
const COMMON = ('the a of and to in was she he it that as with for on her his at by from they but not had ' +
  'lantern keeper river road village night stone houses wind rain streets candles window door light dark ' +
  'walked carried burned fell turned waited watched listened quietly slowly old cold long narrow small').split(' ');
const LONG = ['extraordinary', 'understanding', 'nevertheless', 'remembering', 'disappearing', 'magnificent',
  'whispering', 'everything', 'beautifully', 'conversation', 'mountainside', 'unforgivable'];
const COMPOUND = ['snow-heavy', 'moon-pale', 'well-worn', 'half-forgotten', 'rain-soaked'];
function sentence() {
  const n = 5 + Math.floor(rnd() * 14), w = [];
  for (let i = 0; i < n; i++) w.push(rnd() < 0.1 ? pick(LONG) : rnd() < 0.03 ? pick(COMPOUND) : pick(COMMON));
  if (n > 9) w[4 + Math.floor(rnd() * (n - 8))] += ',';
  const s = w.join(' ');
  return s[0].toUpperCase() + s.slice(1) + pick(['.', '.', '.', '.', '?', '!']);
}
function paragraph(dialogue) {
  if (dialogue && rnd() < 0.3) return `“${sentence().slice(0, -1)},” ${pick(['she', 'he'])} said.` + (rnd() < 0.5 ? ' ' + sentence() : '');
  return Array.from({ length: 1 + Math.floor(rnd() * 6) }, sentence).join(' ');
}
// Soft hyphens in long words, so Chromium hyphenates at line ends and the reader has to undo it.
const hyph = t => t.replace(/\p{L}{9,}/gu, w => w.slice(0, 3) + '­' + w.slice(3, 6) + '­' + w.slice(6));
const doc = (css, body, title) => `<!doctype html><meta charset="utf-8"><title>${title}</title><style>${css}</style>${body}`;
const hf = (font, text) => `<div style="font:8px ${font};width:100%;text-align:center;color:#555">${text}</div>`;

async function makeSynthetic(browser) {
  const dir = path.join(OUT, 'gen'), page = await browser.newPage(), list = [];
  fs.mkdirSync(dir, { recursive: true });

  // Book: indented justified paragraphs, chapters, a scene break, running header + page number.
  let body = '', truth = [];
  for (const ch of ['One', 'Two', 'Three']) {
    body += `<h1>Chapter ${ch}</h1>`; truth.push(`Chapter ${ch}`);
    for (let k = 0; k < 26; k++) {
      if (k === 13) { body += '<p class="sep">* * *</p>'; truth.push('* * *'); }
      const t = paragraph(true); truth.push(t); body += `<p>${hyph(t)}</p>`;
    }
  }
  await page.setContent(doc(`body{margin:0;font:11pt/1.45 Georgia,serif}p{margin:0;text-indent:1.4em;text-align:justify}
    h1{font-size:20pt;font-weight:normal;text-align:center;break-before:page;margin:.8in 0 .4in}h1:first-child{break-before:auto}
    h1+p,.sep+p{text-indent:0}.sep{text-align:center;text-indent:0;margin:1em 0}`, body, 'Synthetic Book'));
  await page.pdf({ path: path.join(dir, 'synthetic-book.pdf'), width: '5in', height: '7.5in', margin: { top: '0.8in', bottom: '0.8in', left: '0.7in', right: '0.7in' },
    displayHeaderFooter: true, headerTemplate: hf('Georgia', 'The Lantern Keeper'), footerTemplate: hf('Georgia', '<span class="pageNumber"></span>') });
  list.push({ name: 'synthetic-book', file: path.join(dir, 'synthetic-book.pdf'),
    truth: { blocks: truth, headings: ['Chapter One', 'Chapter Two', 'Chapter Three'], headers: ['The Lantern Keeper'], noDigits: true } });

  // Chapter openings: each chapter starts with a drop cap (a big first letter beside three lines), once with a
  // letter that is a word of its own ("I") and once after an opening quote.
  body = ''; truth = [];
  ['One', 'Two', 'Three'].forEach((ch, c) => {
    body += `<h1>Chapter ${ch}</h1>`; truth.push(`Chapter ${ch}`);
    for (let k = 0; k < 8; k++) {
      let t = paragraph(false);
      if (!k && c === 1) t = 'I ' + t[0].toLowerCase() + t.slice(1);
      if (!k && c === 2) t = `“${t.slice(0, -1)},” she said.`;
      truth.push(t);
      const cut = !k ? (c === 2 ? 2 : 1) : 0;
      body += `<p>${cut ? `<span class="dc">${t.slice(0, cut)}</span>` : ''}${hyph(t.slice(cut))}</p>`;
    }
  });
  await page.setContent(doc(`body{margin:0;font:11pt/1.45 Georgia,serif}p{margin:0;text-indent:1.4em;text-align:justify}
    h1{font-size:20pt;font-weight:normal;text-align:center;break-before:page;margin:.8in 0 .4in}h1:first-child{break-before:auto}h1+p{text-indent:0}
    .dc{float:left;font-size:3.6em;line-height:.85;margin:.04em .08em 0 0}`, body, 'Chapter Openings'));
  await page.pdf({ path: path.join(dir, 'synthetic-openings.pdf'), width: '5in', height: '7.5in', margin: { top: '0.8in', bottom: '0.8in', left: '0.7in', right: '0.7in' } });
  list.push({ name: 'synthetic-openings', file: path.join(dir, 'synthetic-openings.pdf'),
    truth: { blocks: truth, headings: ['Chapter One', 'Chapter Two', 'Chapter Three'], noDigits: true } });

  // Report: block paragraphs (no indent, gap between), ragged right, section headings, "Page N of M" footer.
  body = '<h1>Annual Report</h1>'; truth = ['Annual Report'];
  const secs = ['Overview', 'Operations', 'Markets', 'People', 'Outlook', 'Risks'];
  for (const s of secs) {
    body += `<h2>${s}</h2>`; truth.push(s);
    for (let k = 0; k < 4; k++) { const t = paragraph(false); truth.push(t); body += `<p>${hyph(t)}</p>`; }
  }
  await page.setContent(doc('body{margin:0;font:10.5pt/1.4 Arial,sans-serif}p{margin:0 0 .8em}h1{font-size:20pt;margin:0 0 .6em}h2{font-size:13pt;margin:1.2em 0 .5em}', body, 'Annual Report'));
  await page.pdf({ path: path.join(dir, 'synthetic-report.pdf'), format: 'Letter', margin: { top: '1in', bottom: '1in', left: '1in', right: '1in' },
    displayHeaderFooter: true, headerTemplate: hf('Arial', 'Annual Report — Synthetic Co.'),
    footerTemplate: hf('Arial', 'Page <span class="pageNumber"></span> of <span class="totalPages"></span>') });
  list.push({ name: 'synthetic-report', file: path.join(dir, 'synthetic-report.pdf'),
    truth: { blocks: truth, headings: ['Annual Report', ...secs], headers: ['Synthetic Co.'], noDigits: true } });

  // Scan: three pages that are only pictures of text.
  const imgs = [];
  for (let i = 0; i < 3; i++) {
    await page.setContent(`<div style="width:560px;padding:40px;font:17px/1.5 Georgia;background:#f2efe6">${[1, 2, 3].map(() => `<p>${paragraph(false)}</p>`).join('')}</div>`);
    imgs.push((await page.locator('div').screenshot()).toString('base64'));
  }
  await page.setContent(imgs.map(b => `<img src="data:image/png;base64,${b}" style="display:block;max-width:100%;max-height:7.4in;break-after:page">`).join(''));
  await page.pdf({ path: path.join(dir, 'synthetic-scan.pdf'), format: 'A5', margin: { top: '0.3in', bottom: '0.3in', left: '0.3in', right: '0.3in' } });
  list.push({ name: 'synthetic-scan', file: path.join(dir, 'synthetic-scan.pdf'), truth: { scan: 3 } });
  await page.close();
  return list;
}

// ---- scoring ----
const TERM = /[.!?…:;)\]"'”’»—–*]$/u;                                   // block ends like a finished sentence
const PAGENUM = /^[-–—\s]*(page\s*)?\d{1,4}(\s*(of|\/)\s*\d{1,4})?[-–—\s]*$/i;
function score(blocks, truth) {
  const mid = [], left = [], wrong = [], isP = b => b.tag === 'P';
  // Mid-sentence breaks: a paragraph ends without punctuation and the next one starts in lower case, or it ends on
  // a comma (except two short lines in a row: that's verse), or a line-end hyphen was left in ("hap- pened").
  for (let i = 1; i < blocks.length; i++) {
    const a = blocks[i - 1], b = blocks[i], verse = a.text.length < 80 && b.text.length < 80;
    if (isP(a) && isP(b) && a.cls === b.cls && (/,$/.test(a.text) && !verse || !TERM.test(a.text) && /^\p{Ll}/u.test(b.text)))
      mid.push(`…${a.text.slice(-40)} ¶ ${b.text.slice(0, 40)}…`);
  }
  for (const b of blocks) { const m = b.text.match(/\p{L}[-‐­] \p{Ll}+/u); if (m) mid.push(`unjoined hyphen: ${m[0]}`); }
  // Leftovers: page-number blocks, short unpunctuated blocks repeated on 3+ pages (running headers), the
  // OceanofPDF watermark; in synthetic files any digit or header text at all (their body text has none).
  const pagesOf = new Map(), key = t => t.toLowerCase().replace(/\d+/g, '#');
  for (const b of blocks.filter(isP)) { const k = key(b.text); if (!pagesOf.has(k)) pagesOf.set(k, new Set()); pagesOf.get(k).add(b.page); }
  for (const b of blocks) {
    if (b.tag === 'FIGURE') continue;
    const t = b.text;
    if (PAGENUM.test(t) || /oceanofpdf/i.test(t) || isP(b) && t.length <= 80 && !TERM.test(t) && pagesOf.get(key(t)).size >= 3 ||
        truth?.noDigits && /\d/.test(t) || truth?.headers?.some(h => t.includes(h))) left.push(t.slice(0, 80));
  }
  // Wrong paragraph breaks: against the known paragraphs when there are some; otherwise suspicious merges
  // (two quotations back to back, which in fiction means two speakers in one paragraph; giant paragraphs).
  if (truth?.scan) {
    const figs = blocks.filter(b => b.tag === 'FIGURE' && /scan/.test(b.text)).length;
    if (figs !== truth.scan) wrong.push(`${figs} of ${truth.scan} pages shown as scans`);
  } else if (truth) {
    const pool = new Map();
    for (const b of blocks) pool.set(b.text, (pool.get(b.text) || 0) + 1);
    for (const t of truth.blocks) { const n = pool.get(t); if (n) pool.set(t, n - 1); else wrong.push(t.slice(0, 70)); }
    for (const h of truth.headings) if (!blocks.some(b => /^H[23]$/.test(b.tag) && b.text === h)) wrong.push('not a heading: ' + h);
  } else {
    for (const b of blocks.filter(isP)) {
      const m = b.text.match(/.{0,30}[^\s“"]”\s+“.{0,30}/u);
      if (m) wrong.push(`quotes run together: …${m[0]}…`);
      if (b.text.length > 4000) wrong.push(`${b.text.length}-char paragraph: ${b.text.slice(0, 40)}…`);
    }
  }
  return { mid, left, wrong };
}

// ---- one PDF in one browser ----
async function check(browser, engine, pdf) {
  const dir = path.join(OUT, `${pdf.name}-${engine}`);
  fs.mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ ...devices[DEVICE[engine]] });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  const shot = name => page.screenshot({ path: path.join(dir, name + '.png') });
  const tap = sel => page.$eval(sel, e => e.click());            // toolbar may be slid away while reading
  const topBlock = () => page.evaluate(() => [...document.querySelectorAll('#text > *')].findIndex(e => e.getBoundingClientRect().bottom > 0));
  const settle = () => page.waitForFunction(() => [...document.querySelectorAll('#text .pg')]
    .filter(p => { const r = p.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; })
    .every(p => p.querySelector('img')), null, { timeout: 30000 }).catch(() => {});
  const posText = () => page.textContent('#pos');

  await page.goto(APP);
  const t0 = Date.now();
  await page.setInputFiles('#file', pdf.file);
  await page.waitForSelector('#nowGo', { timeout: 180000 });
  const secs = Math.round((Date.now() - t0) / 100) / 10;
  await page.waitForTimeout(300); await shot('0-library-added');
  await tap('#nowGo');
  await page.waitForSelector('#text > *');
  await settle(); await shot('1-start');
  const blocks = await page.$$eval('#text > *', es => es.map(e => ({ tag: e.tagName, cls: e.className, page: +e.dataset.p, text: e.textContent })));
  const pages = (await posText()).match(/of (\d+)/)[1];
  const pageNo = async () => +(await posText()).match(/p\. (\d+)/)[1];

  for (const [name, f] of [['2-at-10pct', 0.1], ['3-at-50pct', 0.5]]) {
    await page.evaluate(f => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * f), f);
    await page.waitForTimeout(300); await settle(); await shot(name);
  }
  // Resume: position is saved 400 ms after scrolling stops; reload must come back to the same spot.
  await page.waitForTimeout(800);
  const before = { y: await page.evaluate(() => Math.round(scrollY)), pos: await posText() };
  await page.reload();
  await page.waitForSelector('#text > *'); await page.waitForTimeout(500); await settle();
  const after = { y: await page.evaluate(() => Math.round(scrollY)), pos: await posText() };
  const resume = Math.abs(after.y - before.y) <= 2 && after.pos === before.pos;

  // Settings: bigger text must keep the reader on the same paragraph.
  const top0 = await topBlock();
  await tap('#setBtn');
  await page.$eval('#s-size', e => { e.value = 26; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); });   // drag, then let go
  await page.waitForTimeout(300); await settle(); await shot('4-settings-26px');
  const kept = Math.abs((await topBlock()) - top0) <= 1;

  // Page view: the PDF as printed, opened at the page being read; back to Reflow lands on that page again.
  let pageView = true;
  try {
    const p0 = await pageNo();
    await tap('#rset [data-k=mode] [data-v=page]');
    await page.waitForFunction(() => [...document.querySelectorAll('#text.pages .pg')].some(p => { const r = p.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && p.querySelector('img'); }), null, { timeout: 30000 });
    await page.waitForTimeout(300); await shot('5-page-view');
    const p1 = await pageNo();
    await tap('#rset [data-k=mode] [data-v=reflow]');
    await page.waitForSelector('#text:not(.pages) > *'); await page.waitForTimeout(400);
    const p2 = await pageNo();
    if (Math.abs(p1 - p0) > 1 || Math.abs(p2 - p0) > 1) throw new Error(`page ${p0} became ${p1} in Page view and ${p2} back in Reflow`);
  } catch (e) { pageView = false; errors.push('page view: ' + String(e.message || e).split('\n')[0]); }
  await tap('#rsetClose');

  // Bookmark: the ribbon drops, survives a reload, the bookmark is listed in Go to, and tapping again removes it.
  let bookmark = true;
  try {
    await tap('#markBtn');
    await page.waitForSelector('#ribbon:not([hidden])', { timeout: 3000 });
    await page.waitForTimeout(400); await shot('6-bookmark');
    await page.reload();
    await page.waitForSelector('#text > *'); await page.waitForTimeout(700);
    if (await page.$eval('#ribbon', r => r.hidden)) throw new Error('ribbon gone after reload');
    // Contents opens on Chapters when the book has some: the bookmark is under the Bookmarks tab.
    await tap('#gotoBtn');
    await page.waitForSelector('#sheet[open] .scroll');
    const tabs = !!await page.$('#sheet [role=tab]');
    if (tabs) await page.$$eval('#sheet [role=tab]', ts => ts[1].click());
    await page.waitForSelector('#sheet[open] .mrow');
    await page.waitForTimeout(300); await shot('6b-go-to');
    if (tabs) { await page.$$eval('#sheet [role=tab]', ts => ts[0].click()); await page.waitForSelector('#sheet .hit .snip.ui'); }
    // A chapter picked in Contents opens just under the top bar, not hidden behind it: at its own heading, else the
    // page's heading, else the page's first line (a PDF's own contents can list pages with no heading, like a dedication).
    if ((await page.$$('#sheet .hit .snip.ui')).length > 1) {
      const go = await page.$$eval('#sheet .hit', bs => { const b = bs.filter(b => b.querySelector('.snip.ui'))[1]; b.click(); return { t: b.querySelector('.snip').textContent, p: +b.querySelector('.pg').textContent.match(/\d+/)[0] - 1 }; });
      await page.waitForTimeout(400);
      const at = await page.evaluate(({ t, p }) => {
        const on = [...document.querySelectorAll('#text > *')].filter(e => +e.dataset.p === p), hs = on.filter(e => /^H[23]$/.test(e.tagName));
        const e = hs.find(e => e.textContent.trim() === t) || hs[0] || on[0];
        return e && { text: e.textContent.slice(0, 40), top: Math.round(e.getBoundingClientRect().top), bar: document.querySelector('.rtop').offsetHeight, half: innerHeight / 2 };
      }, go);
      if (!at || at.top < at.bar - 2 || at.top > at.half) throw new Error('chapter not just under the top bar: ' + JSON.stringify(at));
      await tap('#retBtn');
      await page.waitForTimeout(300);
    } else await page.keyboard.press('Escape');
    await tap('#markBtn');
    if (!(await page.$eval('#ribbon', r => r.hidden))) throw new Error('ribbon still there after removing the bookmark');
  } catch (e) { bookmark = false; errors.push('bookmark: ' + String(e.message || e).split('\n')[0]); }
  await tap('#back');
  await page.waitForSelector('#v-library:not([hidden]) #nowCard:not([hidden])');

  // Home: the cover is drawn on the big card, the book's options open on a long press, and a book put in a new
  // collection through them is still there (its shelf on Home, its grid page) after a reload.
  let library = true;
  try {
    // Page 1 drawn as the cover when it is a picture page in a book that isn't a scan, else a bookcloth cover.
    const art = blocks[0]?.tag === 'FIGURE' && blocks[0].page === 0 && !/scan/.test(blocks[0].text);
    await page.waitForFunction(art => { const c = document.querySelector('#nowCard .cover'), i = c?.querySelector('img');
      return art ? i?.complete && i.naturalWidth > 0 : c?.classList.contains('gen') && !i; }, art, { timeout: 15000 });
    await page.waitForTimeout(400); await shot('7-library');
    await page.$eval('#nowCard .slide', b => b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
    await page.waitForSelector('#sheet[open] .act');
    await page.waitForTimeout(300); await shot('7b-book-options');
    await page.locator('#sheet .act', { hasText: 'New collection' }).click();
    await page.fill('#sheet input', 'Favourites');
    await page.press('#sheet input', 'Enter');
    // Its shelf in the Library drawer survives a reload and opens the collection.
    await tap('#libOpen');
    const shelf = () => page.$$eval('#shelfRows .sname', ns => ns.map(n => [n.querySelector('.sn').textContent, n.querySelector('.meta').textContent]).find(t => t[0] === 'Favourites'));
    await page.waitForFunction(() => [...document.querySelectorAll('#shelfRows .sn')].some(h => h.textContent === 'Favourites'));
    await page.waitForTimeout(300); await shot('7c-library');
    await page.reload();   // a relaunch always lands on Home, never in the Library
    await page.waitForSelector('#v-library:not([hidden]) #nowCard:not([hidden])');
    if (await page.$eval('#drawer', d => !d.hidden)) throw new Error('relaunch reopened the Library');
    await tap('#libOpen');
    await page.waitForSelector('#shelfRows .srow');
    const sh = await shelf();
    if (!sh) throw new Error('collection shelf gone after reload');
    if (sh[1] !== '1') throw new Error(`collection shelf says ${sh[1]} books after reload`);
    await page.$$eval('#shelfRows .sname', ns => ns.find(n => n.querySelector('.sn').textContent === 'Favourites').click());
    await page.waitForSelector('#v-shelf:not([hidden]) #grid .book');
    const inIt = await page.$$eval('#grid .book', b => b.length);
    if (inIt !== 1) throw new Error(`book not in its collection after reload (${inIt})`);
    await page.waitForTimeout(300); await shot('7d-collection');
    await tap('#shelfBack');
    await page.waitForSelector('#dLib:not([hidden]) #shelfRows .srow');   // Back has landed (it's a history step)
    await tap('#libClose');
    await page.waitForSelector('#drawer', { state: 'hidden' });
    await tap('#goSettings');
    await tap('#v-settings [data-k=theme] [data-v=dark]');
    await page.waitForTimeout(300); await shot('7e-settings-dark');
    await tap('#setBack');
    await page.waitForSelector('#v-library:not([hidden])');
    await page.waitForTimeout(400); await shot('7f-library-dark');
    await tap('#goSettings');
    await tap('#v-settings [data-k=theme] [data-v=light]');
    await tap('#setBack');
    await page.waitForSelector('#v-library:not([hidden])');
    // Library search finds the book by a piece of its title.
    const title = await page.textContent('#nowT');
    await tap('#libSearch');
    await page.fill('#lq', title.slice(0, 5));
    await page.waitForSelector('#lqList .brow');
    await page.waitForTimeout(200); await shot('7g-find-book');
    await tap('#lqCancel');
    await tap('#libClose');
    await page.waitForSelector('#drawer', { state: 'hidden' });
  } catch (e) { library = false; errors.push('library: ' + String(e.message || e).split('\n')[0]); }

  // Search inside the book: a word from the middle of the book is found, its hit jumps to the match highlighted
  // on screen, and "Back to page N" returns to the page the reader was on.
  let search = true;
  const words = blocks.filter(b => b.tag === 'P').map(b => b.text.match(/\p{L}{7,}/u)?.[0]).filter(Boolean);
  const word = words[Math.floor(words.length / 2)];
  if (word) try {
    await tap('#nowGo');
    await page.waitForSelector('#text > *'); await page.waitForTimeout(400);
    await tap('#findBtn');
    await page.fill('#fq', word);
    await page.waitForSelector('#sheet .hit', { timeout: 15000 });
    await page.waitForTimeout(200); await shot('9-search');
    const want = await page.$eval('#sheet .hit mark', m => m.textContent);
    if (want.toLowerCase() !== word.toLowerCase()) throw new Error(`hit shows “${want}” for “${word}”`);
    await tap('#sheet .hit');
    await page.waitForSelector('#text mark', { timeout: 15000 });
    await page.waitForTimeout(400);
    const seen = await page.$eval('#text mark', m => { const r = m.getBoundingClientRect(); return { t: m.textContent, ok: r.top >= 0 && r.bottom <= innerHeight }; });
    if (seen.t.toLowerCase() !== word.toLowerCase() || !seen.ok) throw new Error(`match not on screen in the reader (${JSON.stringify(seen)})`);
    await shot('9b-search-hit');
    const ret = await page.textContent('#retBtn:not([hidden])', { timeout: 2000 }).catch(() => null);
    if (!ret) throw new Error('no "Back to page" button after a search jump');
    await tap('#retBtn');
    await page.waitForTimeout(400);
    const backTo = +ret.match(/\d+/)[0], now = await pageNo();
    if (Math.abs(now - backTo) > 1) throw new Error(`"${ret}" went to page ${now}`);
  } catch (e) { search = false; errors.push('search: ' + String(e.message || e).split('\n')[0]); }

  // Offline: with the network cut, the app, the book and pdf.js (Page view) must all still load.
  let offline = true;
  try {
    await page.evaluate(() => navigator.serviceWorker.ready);
    down = true;
    await page.reload();
    await page.waitForFunction(() => !document.querySelector('#reader').hidden && document.querySelector('#text > *') || document.querySelector('#nowGo')?.offsetParent, null, { timeout: 15000 });
    if (!await page.$('#reader:not([hidden])')) { await tap('#nowGo'); await page.waitForSelector('#text > *', { timeout: 15000 }); }
    await tap('#setBtn');
    await tap('#rset [data-k=mode] [data-v=page]');
    await page.waitForFunction(() => document.querySelector('#text.pages .pg img'), null, { timeout: 30000 });
    await page.waitForTimeout(300); await shot('8-offline-page-view');
    await tap('#rset [data-k=mode] [data-v=reflow]');
    await page.waitForSelector('#text:not(.pages) > *');
    await tap('#rsetClose');
  } catch (e) {
    offline = false; errors.push('offline: ' + String(e.message || e).split('\n')[0]);
    await shot('8-offline-FAILED').catch(() => {});
    errors.push('offline state: ' + await page.evaluate(() => JSON.stringify({ url: location.href, state: history.state, app: !document.querySelector('#app')?.hidden,
      reader: !document.querySelector('#reader')?.hidden, text: document.body?.innerText.slice(0, 120) })).catch(e => String(e)));
  }
  finally { down = false; }

  // Closing the app starts on Home; only a page the phone threw away and reloaded goes back into the book
  // (the saved screen lives in sessionStorage, which a closed app loses).
  let away = true;
  try {
    await page.waitForTimeout(500);
    const watch = p => { p.on('pageerror', e => errors.push(e.message)); return p; };
    await page.reload();
    await page.waitForSelector('#reader:not([hidden]) #text > *', { timeout: 15000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(dir, '10-reloaded-same-session.png') });
    await page.close();
    const p3 = watch(await ctx.newPage());   // a new tab has no sessionStorage: the app was closed
    await p3.goto(APP);
    await p3.waitForSelector('#v-library:not([hidden]) #nowCard:not([hidden])', { timeout: 15000 });
    await p3.waitForTimeout(1500);
    if (await p3.$eval('#reader', r => !r.hidden)) throw new Error('opened the book after the app was closed');
    await p3.screenshot({ path: path.join(dir, '11-after-close.png') });
  } catch (e) { away = false; errors.push('close/reopen rule: ' + String(e.message || e).split('\n')[0]); }
  await ctx.close();

  fs.writeFileSync(path.join(dir, 'blocks.txt'), blocks.map(b => `[p${b.page + 1}] ${b.tag}${b.cls ? '.' + b.cls.replace(/ /g, '.') : ''}: ${b.text}`).join('\n'));
  const s = score(blocks, pdf.truth);
  const pass = !s.mid.length && !s.left.length && !s.wrong.length && resume && kept && pageView && bookmark && library && (search || !word) && offline && away && !errors.length;
  return { pdf: pdf.name, engine, pages, blocks: blocks.length, ...s, resume, resumeDetail: { before, after }, kept, pageView, bookmark, library, search: word ? search : 'n/a', offline, away, errors, secs, pass };
}

// ---- run ----
const mine = fs.existsSync(path.join(ROOT, 'test-pdfs')) ? fs.readdirSync(path.join(ROOT, 'test-pdfs')).filter(f => /\.pdf$/i.test(f))
  .map(f => ({ name: f.replace(/\.pdf$/i, ''), file: path.join(ROOT, 'test-pdfs', f) })) : [];
const gen = await chromium.launch();
const pdfs = [...mine, ...await makeSynthetic(gen)].filter(p => !process.env.ONLY || p.name.includes(process.env.ONLY));   // ONLY=book: just that one
await gen.close();

const results = [];
for (const engine of ENGINES) {
  const browser = await { chromium, webkit }[engine].launch();
  for (const pdf of pdfs) {
    process.stdout.write(`${engine} ${pdf.name} … `);
    try { results.push(await check(browser, engine, pdf)); }
    catch (e) { results.push({ pdf: pdf.name, engine, mid: [], left: [], wrong: [], errors: [String(e.message || e).split('\n')[0]], pass: false }); }
    const r = results.at(-1);
    console.log(r.pass ? 'PASS' : 'FAIL', r.secs ? `(${r.secs}s to read)` : '');
  }
  await browser.close();
}
server.close();
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));

const n = a => a.length || '0';
console.log('\n| PDF | Browser | Pages | Blocks | Mid-sentence breaks | Leftover headers / page numbers | Wrong paragraph breaks | Resume & settings | Page view & bookmark | Library & collections | Search | Offline | 15 min | Result |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
const ok = v => v === 'n/a' ? v : v ? 'ok' : 'FAIL';
for (const r of results)
  console.log(`| ${r.pdf} | ${r.engine} | ${r.pages ?? '-'} | ${r.blocks ?? '-'} | ${n(r.mid)} | ${n(r.left)} | ${n(r.wrong)} | ${ok(r.resume && r.kept)} | ${ok(r.pageView && r.bookmark)} | ${ok(r.library)} | ${ok(r.search)} | ${ok(r.offline)} | ${ok(r.away)} | ${ok(r.pass).replace('ok', 'PASS')} |`);
for (const r of results.filter(r => !r.pass)) {
  console.log(`\n${r.pdf} / ${r.engine}:`);
  for (const [k, v] of [['mid-sentence', r.mid], ['leftover', r.left], ['wrong break', r.wrong], ['error', r.errors]])
    for (const x of v.slice(0, 4)) console.log(`  ${k}: ${x}`);
  if (r.resume === false || r.kept === false) console.log('  resume/settings:', JSON.stringify(r.resumeDetail), 'kept place:', r.kept);
}
process.exitCode = results.every(r => r.pass) ? 0 : 1;
