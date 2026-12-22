#!/usr/bin/env node
/**
 * The site in the browsers people actually hold.
 *
 * tools/verify.cjs sweeps every page at ten widths, in Chromium. Every browser
 * on an iPhone is WebKit, whatever its icon says, and Firefox is its own
 * engine; for the site's first year "works in Safari" was argued from
 * compatibility tables because neither would install in the machine the site
 * was written on. CI can install all three, so this is where it is proven.
 *
 * On every device below: each page is served under the production CSP, does
 * not scroll sideways, and logs no error; the phone menu opens and every link
 * in it is drawn; the scroll reveal leaves nothing hidden. Then /record/seat is
 * played the way a reader plays it, to the end: the chamber is drawn, the
 * count on screen is the count in the table, the buttons are on screen when
 * they are needed, a member can be looked up, the picture saves, and it can
 * be started again. It is played once more with reduced motion, and the page
 * is opened with scripts off, where it must still be the whole paper.
 *
 * Screenshots land in engines/ (gitignored); CI keeps them as an artifact, so
 * a person can look at an iPhone without owning one.
 *
 *   node tools/check-engines.cjs                      all three engines
 *   ENGINES=chromium node tools/check-engines.cjs     what a sandbox has
 */
const fs = require('fs');
const path = require('path');
const { serve, CSP_PROBE, PAGES } = require('./verify.cjs');
const pw = (() => {
  for (const id of ['playwright', '@playwright/test', '/opt/node22/lib/node_modules/playwright']) {
    try { return require(id); } catch { /* try the next one */ }
  }
  console.error('check-engines: playwright not found'); process.exit(1);
})();
const { devices } = pw;
const OUT = 'engines';
const ENGINES = (process.env.ENGINES || 'chromium,firefox,webkit').split(',');
const phone = (width, height) => ({ viewport: { width, height }, hasTouch: true });

const DEVICES = [
  ['webkit', 'iphone', devices['iPhone 15']],
  ['webkit', 'iphone-se', devices['iPhone SE']],
  ['webkit', 'iphone-landscape', devices['iPhone 15 landscape']],
  ['webkit', 'ipad', devices['iPad Pro 11']],
  ['webkit', 'safari', { viewport: { width: 1440, height: 900 } }],
  ['firefox', 'firefox', { viewport: { width: 1366, height: 768 } }],
  ['firefox', 'firefox-phone', phone(360, 740)],
  ['chromium', 'pixel', devices['Pixel 7']],
  ['chromium', 'galaxy', devices['Galaxy S9+']],
  ['chromium', 'smallest-phone', phone(320, 568)],
  ['chromium', 'phone-landscape', phone(780, 360)],
  ['chromium', 'chrome', { viewport: { width: 1440, height: 900 } }],
].filter(([e]) => ENGINES.includes(e));

const problems = [];

async function open(browser, name, options) {
  const ctx = await browser.newContext({ ...options, serviceWorkers: 'block', acceptDownloads: true });
  const page = await ctx.newPage();
  const at = { path: '' };
  const bad = (m) => problems.push(`${name.padEnd(17)} ${at.path}  ${m}`);
  if (options.javaScriptEnabled !== false) await page.addInitScript(CSP_PROBE);
  await serve(page, (p) => bad(`broken reference ${p}`));
  page.on('pageerror', (e) => bad(`error: ${e.message}`));
  // Two messages are about this harness, not the site. The 503 stubs are
  // deliberate, and each engine words them its own way. And Firefox logs that
  // it skipped the page cross-fade because the tab was hidden, which here it
  // is: four windows run at once and only one can be in front.
  const ours = /Failed to load resource|503|Skipped ViewTransition due to document being hidden/;
  page.on('console', (m) => { if (m.type() === 'error' && !ours.test(m.text())) bad(`console: ${m.text()}`); });
  const go = async (p) => { at.path = p; const r = await page.goto('https://local.test' + p, { waitUntil: 'load' }); if (r?.status() !== 200) bad('not served'); };
  const shot = (what, o = {}) => page.screenshot({ path: path.join(OUT, `${name}-${what}.png`), ...o });
  return { ctx, page, bad, go, shot };
}

async function everyPage(browser, name, options) {
  const { ctx, page, bad, go, shot } = await open(browser, name, options);
  for (const p of PAGES) {
    await go(p);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (wide > 0) bad(`scrolls sideways by ${wide}px`);
    for (const v of await page.evaluate(() => window.__csp || [])) bad(`CSP: ${v.directive} blocked ${v.blocked}`);
  }
  // The reveal: walk the home page and look for anything still faded out.
  await go('/');
  // The opening draws itself in. Give it its time, then the headline must be there.
  await page.waitForTimeout(3500);
  if (!(await page.evaluate(() => +getComputedStyle(document.querySelector('.hero h1')).opacity > 0.95))) bad('the home headline never arrives');
  await shot('home');
  const height = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < height; y += options.viewport.height * 0.6) {
    await page.evaluate((v) => scrollTo({ top: v, behavior: 'instant' }), y);
    await page.waitForTimeout(60);
  }
  await page.evaluate(() => document.querySelector('.seat').scrollIntoView({ behavior: 'instant' }));
  await page.waitForTimeout(1200);
  const faded = await page.evaluate(() => [...document.querySelectorAll('.seat .rv')].filter((e) => +getComputedStyle(e).opacity < 0.95).length);
  if (faded) bad(`${faded} revealed blocks stay faded`);
  await shot('home-seat');

  // Alberta: the columns stand as tall as their share, and picking one marks it and says so.
  await go('/record/alberta');
  await page.waitForTimeout(1800);
  await page.selectOption('#ed', { label: 'Central Peace-Notley' });
  await page.waitForTimeout(300);
  const ab = await page.evaluate(() => {
    const cols = [...document.querySelectorAll('.cols i')], me = document.querySelectorAll('.cols .me');
    return { n: cols.length, thin: Math.min(...cols.map((c) => c.getBoundingClientRect().width)), short: Math.min(...cols.map((c) => c.getBoundingClientRect().height)), me: me.length, red: me[0] && getComputedStyle(me[0]).backgroundImage.includes('200, 16, 46'), says: document.getElementById('ed-line').textContent };
  });
  if (ab.n !== 87 || ab.thin < 2 || ab.short < 100) bad(`the divisions are not drawn: ${ab.n}, the narrowest ${ab.thin.toFixed(1)}px, the shortest ${ab.short.toFixed(0)}px`);
  if (ab.me !== 1 || !ab.red || !ab.says.startsWith('Central Peace-Notley: 6,409')) bad(`picking a division did not mark it: ${ab.me}, "${ab.says}"`);
  await page.evaluate(() => document.querySelector('.ab-draw').scrollIntoView({ behavior: 'instant' }));
  await shot('alberta');

  await go('/record');
  await shot('record', { fullPage: false });
  if (await page.locator('.nav .toggle').isVisible()) {
    await page.click('.nav .toggle');
    await page.waitForTimeout(500);
    const hidden = await page.evaluate(() => [...document.querySelectorAll('#navmenu li a')].filter((a) => { const r = a.getBoundingClientRect(); return !r.width || getComputedStyle(a).visibility !== 'visible'; }).length);
    if (hidden) bad(`the open menu does not draw ${hidden} of its links`);
    await shot('menu');
  }
  await ctx.close();
}

/** How many pixels of the chamber are white, and how many are the reader's red. */
const pixels = () => {
  const c = document.getElementById('house'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let white = 0, red = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i] > 250 && d[i + 1] > 250 && d[i + 2] > 250) white++; else if (d[i] > 180 && d[i + 1] < 60) red++; }
  return { white: white / (c.width * c.height), red };
};
/** Whether a control is on screen and is what a finger there would hit. */
const reachable = (sel) => {
  const e = document.querySelector(sel), r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return r.height >= 44 && !!hit && (hit === e || e.contains(hit));
};

/** Whether the first line of what just changed can be read: not under the chamber, the nav or the buttons. */
const readable = (sel) => {
  const e = document.querySelector(sel), r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 20, r.top + Math.min(12, r.height / 2));
  return !!hit && (hit === e || e.contains(hit));
};

/** Where everything stood, for a failure nobody can watch happen. */
const where = (sel) => {
  const box = (e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.top)}-${Math.round(r.bottom)}`; };
  const e = document.querySelector(sel), r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 20, r.top + Math.min(12, r.height / 2));
  return `(line ${box(e)}, stage ${box(document.getElementById('stage'))}, bar ${box(document.getElementById('bar'))}, screen ${innerHeight}, scrolled ${Math.round(scrollY)}, over it ${hit ? hit.id || hit.className || hit.tagName : 'nothing'}, "${document.querySelector('article.q.on .qt').textContent.trim().slice(0, 40)}")`;
};

async function playSeat(browser, name, options, reducedMotion) {
  const calm = reducedMotion === 'reduce';
  const { ctx, page, bad, go, shot } = await open(browser, name, { ...options, reducedMotion });
  const settle = () => page.waitForTimeout(calm ? 60 : 1700);
  await go('/record/seat');
  await page.waitForSelector('.room.run', { timeout: 5000 }).catch(() => bad('the page never started'));
  if (!calm) await shot('seat-0');
  const total = await page.locator('article.q').count();
  if ((await page.locator('article.q:visible').count()) !== 1) bad('more than one question is showing');

  // The keyboard first: a reader who cannot point must be able to vote.
  await page.evaluate(() => document.getElementById('panel').scrollIntoView({ block: 'start', behavior: 'instant' }));
  let p = await page.evaluate(pixels);
  if (p.white < 0.05 || p.red < 50) bad(`the chamber is not drawn (${(p.white * 100).toFixed(1)}% white, ${p.red} red)`);
  await page.focus('[data-vote="Y"]');
  await page.keyboard.press('Enter');
  await settle();
  const checkCount = async () => {
    const r = await page.evaluate(() => {
      const q = document.querySelector('article.q.on'), sum = (n) => [...q.querySelectorAll('tbody tr')].reduce((t, tr) => t + +tr.cells[n].textContent, 0);
      return { shown: `${document.getElementById('ty').textContent} / ${document.getElementById('tn').textContent}`, table: `Yea ${sum(1)} / Nay ${sum(2)}`, mine: q.querySelector('.mine').textContent };
    });
    if (r.shown !== r.table) bad(`the chamber says "${r.shown}" and the table says "${r.table}"`);
    if (!(await page.evaluate(readable, 'article.q.on .mine'))) bad(`the result of the vote is hidden behind something ${await page.evaluate(where, 'article.q.on .mine')}`);
    if (!/^You (voted|sat)/.test(r.mine)) bad(`no line for the reader: "${r.mine}"`);
  };
  await checkCount();
  // The House dividing is the point; it has to be on screen when it happens.
  const seen = await page.evaluate(() => { const r = document.getElementById('house').getBoundingClientRect(), nav = document.querySelector('.nav').offsetHeight; return (Math.min(r.bottom, innerHeight) - Math.max(r.top, nav)) / r.height; });
  if (seen < 0.85) bad(`only ${Math.round(seen * 100)}% of the chamber is on screen after a vote`);
  p = await page.evaluate(pixels);
  if (p.white < 0.03 || p.red < 50) bad(`the divided chamber is not drawn (${(p.white * 100).toFixed(1)}% white, ${p.red} red)`);
  if (!calm) await shot('seat-1');

  // A quick reader taps while the page is still gliding to the next bill.
  const hurry = async () => {
    await page.evaluate((ms) => { document.getElementById('next').click(); return new Promise((r) => { setTimeout(() => { document.querySelector('[data-vote="A"]').click(); r(); }, ms); }); }, 250);
    await settle();
    if (!(await page.evaluate(readable, 'article.q.on .mine'))) bad(`a quick tap leaves the result hidden ${await page.evaluate(where, 'article.q.on .mine')}`);
  };
  const ballots = ['N', 'Y', 'A', 'Y', 'N'];
  for (const v of ballots) {
    // A reader goes down the table before going on; the next question must come back up.
    await page.evaluate(() => scrollBy({ top: 400, behavior: 'instant' }));
    await page.click('#next');
    await settle();
    if (!(await page.evaluate(readable, 'article.q.on .qt'))) bad(`the next question is hidden behind something ${await page.evaluate(where, 'article.q.on .qt')}`);
    // On a phone the buttons ride the foot of the screen, whatever the length of the bill.
    if (options.viewport.width < 820 && !(await page.evaluate(reachable, `[data-vote="${v}"]`))) bad(`the ${v} button is not under a finger`);
    await page.click(`[data-vote="${v}"]`);
    await settle();
    await checkCount();
  }
  if (!calm) for (let i = 0; i < 4; i++) { await page.evaluate(() => scrollBy({ top: 400, behavior: 'instant' })); await hurry(); }
  await page.click('#tally');
  await settle();
  if (!(await page.evaluate(readable, '#verdict'))) bad('the verdict is hidden behind something');
  const end = await page.evaluate(() => ({ verdict: document.getElementById('verdict').textContent, house: document.getElementById('house-line').textContent, rows: [...document.querySelectorAll('#with .v')].map((e) => e.textContent) }));
  if (!/^You (voted most often with|sat with every)/.test(end.verdict)) bad(`verdict reads "${end.verdict}"`);
  if (!/^You cast 5 votes/.test(end.house)) bad(`the house line reads "${end.house}"`);
  if (!end.rows.length || end.rows.some((t) => !/^\d of [1-5]$/.test(t))) bad(`the bench counts read ${end.rows.join(', ')}`);
  if (!calm) await shot('seat-2');
  await page.selectOption('#mp', { index: 60 });
  if (!/(voted as you did on \d of the \d|cast no vote)/.test(await page.textContent('#mp-line'))) bad('looking up a member says nothing');
  if (!calm) {
    await page.locator('#mp').scrollIntoViewIfNeeded();
    await shot('seat-3');
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).catch(() => null), page.click('#save')]);
    if (!file) bad('the picture does not save'); else await file.saveAs(path.join(OUT, `${name}-picture.png`));
  }
  await page.click('#again');
  await settle();
  if ((await page.locator('article.q:visible').count()) !== 1 || !(await page.textContent('#where')).endsWith(`1 of ${total}`)) bad('starting again does not');

  // Sitting out all of them is a choice too, and must reach an ending.
  if (calm) {
    for (let i = 0; i < total; i++) { await page.click('[data-vote="A"]'); if (i < total - 1) await page.click('#next'); }
    await page.click('#tally');
    if ((await page.textContent('#verdict')) !== 'You sat every vote out.') bad(`an empty paper reads "${await page.textContent('#verdict')}"`);
  }
  await ctx.close();
}

async function noScript(browser, name, options) {
  const { ctx, page, bad, go, shot } = await open(browser, name, { ...options, javaScriptEnabled: false });
  await go('/record/seat');
  const [shown, counts, stage] = [await page.locator('article.q:visible').count(), await page.locator('article.q .count > summary:visible').count(), await page.locator('.room .stage:visible, .room .bar:visible, .room .result:visible').count()];
  const total = await page.locator('article.q').count();
  if (shown !== total || counts !== total) bad(`scripts off: ${shown} of ${total} questions and ${counts} counts are readable`);
  if (stage) bad('scripts off: controls that need a script are showing');
  await shot('noscript');
  await ctx.close();
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browsers = {};
  for (const e of new Set(DEVICES.map((d) => d[0]))) browsers[e] = await pw[e].launch();
  const jobs = DEVICES.flatMap(([e, name, o]) => {
    const { defaultBrowserType, ...options } = o;
    return [
      [name, () => everyPage(browsers[e], name, options)],
      [name, () => playSeat(browsers[e], name, options, 'no-preference')],
      [name, () => playSeat(browsers[e], name, options, 'reduce')],
      [name, () => noScript(browsers[e], name, options)],
    ];
  });
  const total = jobs.length;
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let j; (j = jobs.shift());) await j[1]().catch((err) => problems.push(`${j[0].padEnd(17)} stopped: ${err.message.split('\n')[0]}`));
  }));
  for (const b of Object.values(browsers)) await b.close();
  if (problems.length) console.log([...new Set(problems)].map((m) => '  ' + m).join('\n'));
  console.log(`check-engines: ${ENGINES.join(', ')}; ${DEVICES.length} devices × ${PAGES.length} pages, ${total} runs, ${problems.length} problem(s)`);
  process.exit(problems.length ? 1 : 0);
})();
