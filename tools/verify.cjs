#!/usr/bin/env node
/**
 * The pre-push sweep, committed.
 *
 * CLAUDE.md has required this for a while — "sweep every page across 10
 * viewports for horizontal overflow, console errors and undersized tap
 * targets, then run the contrast audit" — but the script that did it lived in
 * a scratch directory and died with the session, exactly like the French pass
 * did. A convention that cannot be re-run is a convention that silently stops
 * being true. This is that sweep, in the repo.
 *
 * It serves .vercel/output/static through request interception rather than a
 * dev server, so it exercises the bytes Vercel will actually publish and needs
 * no network.
 *
 *   node tools/verify.cjs [.vercel/output/static]
 */
const path = require('path');
const fs = require('fs');

/**
 * Playwright is deliberately NOT in package.json.
 *
 * Vercel installs devDependencies to build, so listing a browser-automation
 * library there would add its weight to every single deploy of a site that
 * never uses it at runtime. CI installs it explicitly instead (--no-save), and
 * the sandbox has it globally. Resolve whichever is present.
 */
function loadChromium() {
  for (const m of ['playwright', '@playwright/test', '/opt/node22/lib/node_modules/playwright']) {
    try { return require(m).chromium; } catch { /* try the next one */ }
  }
  console.error('verify: playwright not found — run `npm i --no-save playwright`');
  process.exit(1);
}
const chromium = loadChromium();

/** axe-core IS a devDependency: 568 kB, dev-only, and it never reaches a page. */
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const ROOT = process.argv[2] || '.vercel/output/static';

/**
 * Every page the sitemap lists, read from the BUILT sitemap, plus the pages it
 * deliberately leaves out. This list used to be typed, and it had silently
 * skipped /read/the-red-is-the-work since the day that read shipped.
 */
const NOT_IN_SITEMAP = ['/fr', '/support', '/offline', '/404.html'];
const PAGES = (() => {
  const xml = fs.readdirSync(ROOT).filter((f) => /^sitemap-\d+\.xml$/.test(f)).map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('');
  const listed = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  if (!listed.length) { console.error(`verify: no sitemap pages found under ${ROOT} — build first`); process.exit(1); }
  return [...new Set([...listed, ...NOT_IN_SITEMAP])];
})();

// 320 is the narrowest phone still in use; 2560 catches a layout that only
// centres by accident. The middle values are the real traffic.
const VIEWPORTS = [320, 360, 390, 414, 600, 768, 1024, 1280, 1920, 2560];

const MIME = { html: 'text/html', css: 'text/css', js: 'text/javascript',
  png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', woff2: 'font/woff2',
  ico: 'image/x-icon', json: 'application/json', webmanifest: 'application/manifest+json',
  xml: 'application/xml', txt: 'text/plain' };

/**
 * Three kinds of request are deliberately not served from the static output,
 * and a sweep that counted them as 404s would drown the real signal:
 *
 *   - Another origin. Umami and Vercel Speed Insights live on their own hosts.
 *     The page is required to work without them, so they answer 204 and the
 *     sweep proves the page does not depend on either.
 *   - /api/*. Those are serverless routes; a static build has no such file.
 *     They answer 503 ON PURPOSE, so every page is swept in the state an
 *     outage leaves it: the client refresh fails and the build's figures
 *     stand. This comment used to claim that tested "on failure the page says
 *     a source is not responding"; nothing here asserted it, and the build it
 *     swept had live data, so no notice was ever due. tools/check-live.cjs is
 *     what asserts it now, on every build and on the offline one in CI.
 *   - /_vercel/*. SAME-ORIGIN, but served by the platform's edge and never
 *     written into the build. `webAnalytics: { enabled: true }` puts
 *     `/_vercel/insights/script.js` on every page at BUILD time — the tag is
 *     in the HTML, only the file is absent — so before this case existed the
 *     sweep reported 20 pages × 10 viewports = 200 broken references and
 *     `main` went red. It answers 204, on the same logic as another origin:
 *     the page must work without it. That it is 204 and not 200 is the point,
 *     because /offline and every fallback path must survive its absence.
 *     Narrow on purpose — `/_vercel/` only, not a wildcard for anything
 *     missing.
 *
 * Anything else that 404s is a genuinely broken reference, and is counted.
 */
/**
 * The production Content-Security-Policy, served on every HTML response here
 * exactly as Vercel serves it, so the sweep proves the policy against every
 * page at every width. tools/check-csp.cjs proves the hash LIST matches the
 * build; this proves the policy does not BREAK anything — a directive that
 * blocks the nav toggle or the share button shows up as a violation below,
 * not as a bug report from a reader.
 */
const CSP = (() => {
  const cfg = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
  const rule = (cfg.headers || []).find((h) => h.source === '/(.*)');
  return rule?.headers?.find((h) => h.key.toLowerCase() === 'content-security-policy')?.value || '';
})();

/**
 * Words run together where an inline element meets text with no space between.
 * Astro's compressHTML drops whitespace that contains a newline next to a tag,
 * so `lands at roughly⏎<strong>` rendered "roughly$50,047", and a reader saw
 * "as published byOpenParliament.ca". It read fine in the source, and no
 * checker looked at rendered word boundaries. This reads the page as laid out:
 * only elements whose COMPUTED display is inline count, so a link styled as a
 * block, or a flex item, is not a false alarm. <sup>/<sub> are exempt because a
 * footnote marker is meant to touch its word.
 */
const GLUE_PROBE = `(() => {
  const L = /[\\p{L}\\p{N}.,;:!?)\\]’”»]$/u, R = /^[\\p{L}\\p{N}$(\\[“‘«]/u;
  const inline = (n) => n && n.nodeType === 1 && getComputedStyle(n).display === 'inline';
  const textOf = (n) => (n && (n.nodeType === 3 || inline(n)) ? n.textContent : '');
  const out = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (/^(SCRIPT|STYLE|SUP|SUB|BR|WBR|svg)$/i.test(el.tagName) || !inline(el) || el.closest('svg,[aria-hidden="true"]')) continue;
    if (!el.getClientRects().length) continue;   // inside a display:none parent, so not rendered at this width
    const t = el.textContent;
    if (!t.trim()) continue;
    const before = textOf(el.previousSibling), after = textOf(el.nextSibling);
    if (L.test(before) && R.test(t)) out.push(before.slice(-18) + '|' + t.slice(0, 18));
    if (L.test(t) && R.test(after)) out.push(t.slice(-18) + '|' + after.slice(0, 18));
  }
  return [...new Set(out)];
})()`;

/** Runs in every document before any page script: records CSP violations. */
const CSP_PROBE = `
  window.__csp = [];
  document.addEventListener('securitypolicyviolation', (e) => {
    window.__csp.push({ directive: e.effectiveDirective, blocked: e.blockedURI, sample: (e.sample || '').slice(0, 60) });
  });
`;

function serve(page, onBroken, { stallOthersMs = 0 } = {}) {
  return page.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.host !== 'local.test') {
      if (!stallOthersMs) return route.fulfill({ status: 204, body: '' });
      return new Promise((done) => setTimeout(() => done(route.fulfill({ status: 204, body: '' }).catch(() => {})), stallOthersMs));
    }
    if (u.pathname.startsWith('/api/')) {
      return route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"stubbed by tools/verify.cjs"}' });
    }
    if (u.pathname.startsWith('/_vercel/')) return route.fulfill({ status: 204, body: '' });
    let f = path.join(ROOT, decodeURIComponent(u.pathname));
    if (f.endsWith('/')) f += 'index.html';
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f) && fs.existsSync(f + '/index.html')) f += '/index.html';
    if (fs.existsSync(f) && fs.statSync(f).isFile()) {
      const html = f.endsWith('.html');
      return route.fulfill({
        status: 200,
        contentType: MIME[path.extname(f).slice(1)] || 'application/octet-stream',
        headers: html && CSP ? { 'content-security-policy': CSP } : {},
        body: fs.readFileSync(f),
      });
    }
    onBroken(u.pathname);
    return route.fulfill({ status: 404, body: 'not found' });
  });
}

/** Relative luminance contrast, computed against the nearest opaque ancestor. */
const CONTRAST_PROBE = () => {
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const L = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const parse = (s) => { const m = s.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/); return m ? [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]] : null; };
  const bgOf = (el) => { let n = el; while (n && n !== document.documentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c[3] > 0.9) return c; n = n.parentElement; } return [0, 0, 0, 1]; };
  const out = [];
  for (const el of document.querySelectorAll('p,span,div,li,h1,h2,h3,h4,a,strong,em,dt,dd,td,th,label,button,figcaption,summary')) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity < 0.5) continue;
    const fg = parse(cs.color); if (!fg) continue;
    const bg = bgOf(el);
    const a = L(...fg.slice(0, 3)), b = L(...bg.slice(0, 3));
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const px = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 700;
    const large = px >= 24 || (px >= 18.66 && bold);
    const need = large ? 3 : 4.5;
    if (ratio < need - 0.01) out.push({ ratio: +ratio.toFixed(2), need, px: +px.toFixed(1), text: el.textContent.trim().slice(0, 52) });
  }
  return out;
};

/** Anything interactive that is not inline in a run of text must reach 24px. */
const TAP_PROBE = () => {
  const out = [];
  for (const el of document.querySelectorAll('a,button,input,select,summary,[role="button"]')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    // Inline links in prose. A table cell is a run of text too: Papers No. 05
    // and 06 footnote the rows of their tables, and a superscript "7" after a
    // sentence in a cell is the same affordance as one after a sentence in a
    // paragraph. Block-styled links in cells (none exist) would still count.
    if (cs.display === 'inline' && el.closest('p,li,dd,figcaption,td,th')) continue;
    if (r.width < 24 || r.height < 24) out.push({ text: (el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 34), w: Math.round(r.width), h: Math.round(r.height) });
  }
  return out;
};

/**
 * The service worker needs its own check, and this is not belt-and-braces.
 *
 * Astro copies public/ verbatim without parsing it, and the sweep below blocks
 * service workers outright (see the comment on newContext), so nothing else in
 * this repo ever reads sw.js. A syntax error in it would ship silently — and a
 * broken service worker is worse than no service worker, because it is exactly
 * the thing that can leave somebody looking at a stale figure on a site whose
 * whole claim is that the figures are current.
 */
/**
 * The phone menu and the sticky nav, at the sizes the width sweep never uses.
 *
 * Every viewport above is 900px tall and never opens the menu, which is how
 * three faults shipped: on a 375x667 phone the open menu wrapped its last six
 * links into a second column that overflow clipped, so touch could not reach
 * The bill, The record, The reads, Receipts, Coalition or FR; the closed menu
 * left all eleven links in the tab order at zero height; and a link to
 * /record/divisions#v73 landed the row under the sticky bar. The nav is the
 * same component on every page, so one page proves it.
 */
async function checkNavigation(browser) {
  const problems = [];
  // With no script at all, the menu must still start closed on a phone, open
  // when its toggle (a link to #navmenu) is followed, show a close link a
  // finger can hit, and close again when that link is followed. Until October
  // 2026 a <noscript> rule forced the menu open and hid the toggle, and a
  // reader whose Chrome ran no script got a screen of menu with no way out;
  // nothing here loaded a page with scripts off, so nothing saw it.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    await serve(page, () => {});
    await page.goto('https://local.test/', { waitUntil: 'load' });
    const state = () => page.evaluate(() => {
      const m = document.getElementById('navmenu'), t = document.querySelector('.nav .toggle'), c = document.querySelector('#navmenu .close');
      const r = c ? c.getBoundingClientRect() : { width: 0, height: 0 };
      return { open: getComputedStyle(m).visibility === 'visible', toggle: getComputedStyle(t).display !== 'none', closeW: r.width, closeH: r.height };
    });
    let s = await state();
    if (s.open) problems.push('390x844  no script: the menu starts open');
    if (!s.toggle) problems.push('390x844  no script: the menu toggle is hidden');
    await page.click('.nav .toggle');
    // Let the menu finish opening. Clicking the close link while it was still
    // sliding failed about 4 times in 10, whatever the build, and hung the sweep.
    await page.waitForTimeout(450);
    s = await state();
    if (!s.open) problems.push('390x844  no script: following the toggle does not open the menu');
    if (s.closeW < 24 || s.closeH < 24) problems.push(`390x844  no script: the close link is ${Math.round(s.closeW)}x${Math.round(s.closeH)}, under 24px`);
    await page.click('#navmenu .close');
    await page.waitForTimeout(450);   // the .3s collapse transition, and a margin
    s = await state();
    if (s.open) problems.push('390x844  no script: the close link does not close the menu');
    await ctx.close();
  }

  // Wherever the full row is shown (no toggle), it must be ONE row, beside
  // the brand. From 921 to 1239px it was not: the links dropped under the
  // brand or wrapped onto two lines, the sticky nav stood up to 184px tall,
  // and the sweep's widths (1024, 1280) never landed where it showed. So
  // every 16px from 900 to 1600, not only the sweep's ten widths.
  {
    const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    await serve(page, () => {});
    await page.goto('https://local.test/', { waitUntil: 'load' });
    for (let w = 900; w <= 1600; w += 16) {
      await page.setViewportSize({ width: w, height: 900 });
      const r = await page.evaluate(() => {
        if (getComputedStyle(document.querySelector('.nav .toggle')).display !== 'none') return null;
        const brand = document.querySelector('.nav .brand').getBoundingClientRect();
        // An undrawn link (the no-script close) has no row; see the loop below.
        const tops = [...document.querySelectorAll('#navmenu a')].filter((a) => getComputedStyle(a).display !== 'none').map((a) => a.getBoundingClientRect().top);
        return { rows: new Set(tops.map((t) => Math.round(t / 4))).size, under: tops.some((t) => t >= brand.bottom) };
      });
      if (r && (r.rows > 1 || r.under)) problems.push(`${w}px  the desktop nav is not one row beside the brand (${r.rows} row${r.rows > 1 ? 's' : ''}${r.under ? ', under the brand' : ''}); raise the breakpoint in Nav.astro`);
    }
    await ctx.close();
  }
  for (const [w, h] of [[320, 568], [360, 640], [375, 667], [390, 664], [740, 360], [844, 390]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', hasTouch: true });
    const page = await ctx.newPage();
    await serve(page, () => {});
    await page.goto('https://local.test/', { waitUntil: 'load' });
    const exposed = await page.evaluate(() =>
      [...document.querySelectorAll('#navmenu a')].filter((a) => getComputedStyle(a).visibility !== 'hidden').length);
    if (exposed) problems.push(`${w}x${h}  closed menu leaves ${exposed} links in the tab order`);
    await page.click('.toggle');
    await page.waitForTimeout(450);   // the .3s collapse transition, and a margin
    // A finger can only scroll the menu vertically; overflow-x is hidden. So
    // bring each link into view by scrollTop alone, then hit-test its centre.
    const unreachable = await page.evaluate(() => {
      const m = document.getElementById('navmenu');
      const out = [];
      for (const a of m.querySelectorAll('a')) {
        // The no-script close link is not drawn while a script runs the
        // menu (Nav.astro); a link that is not rendered is not one a finger
        // needs to reach. The scripts-off check above proves that one.
        if (getComputedStyle(a).display === 'none') continue;
        m.scrollLeft = 0;
        m.scrollTop = Math.max(0, a.getBoundingClientRect().top - m.getBoundingClientRect().top + m.scrollTop - 8);
        const r = a.getBoundingClientRect();
        const x = r.left + Math.min(r.width / 2, 20), y = r.top + r.height / 2;
        const hit = x >= 0 && x < innerWidth && y >= 0 && y < innerHeight ? document.elementFromPoint(x, y) : null;
        if (!hit || !(hit === a || a.contains(hit))) out.push(a.textContent.trim().replace(/\s+/g, ' '));
      }
      return out;
    });
    if (unreachable.length) problems.push(`${w}x${h}  open menu: cannot reach ${unreachable.join(', ')}`);
    // Tabbing out of the open menu must close it, not leave it drawn over the page.
    await page.focus('#navmenu .aux li:last-child a');
    await page.keyboard.press('Tab');
    if ((await page.getAttribute('.toggle', 'aria-expanded')) !== 'false') problems.push(`${w}x${h}  menu stays open after focus leaves it`);
    await ctx.close();
  }
  // A slow third party must not hold the page's own scripts hostage. Umami was
  // loaded with defer, and deferred and module scripts run in document order,
  // so while cloud.umami.is stalled the menu (and the share band, and the
  // count-up) did nothing: an 8 s stall, an 8.5 s dead menu. Every other check
  // here answers other origins instantly, which is exactly why none saw it.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    await serve(page, () => {}, { stallOthersMs: 8000 });
    const t0 = Date.now();
    await page.goto('https://local.test/', { waitUntil: 'commit' });
    let works = false;
    while (!works && Date.now() - t0 < 3000) {
      await page.click('.toggle', { timeout: 500 }).catch(() => {});
      works = (await page.getAttribute('.toggle', 'aria-expanded').catch(() => null)) === 'true';
      if (!works) await page.waitForTimeout(150);
    }
    if (!works) problems.push('390x844  the menu does not work while a third-party script is still loading');
    await ctx.close();
  }
  for (const [w, h] of [[390, 844], [1280, 900]]) {
    // Reduced motion makes the jump instant. With smooth scrolling the first
    // version of this check measured before the scroll arrived, saw the row
    // far below the nav, and passed a build where it lands underneath.
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await serve(page, () => {});
    await page.goto('https://local.test/record/divisions#v73', { waitUntil: 'load' });
    await page.waitForTimeout(300);
    const at = await page.evaluate(() => {
      const row = document.getElementById('v73');
      if (!row) return null;
      const r = row.getBoundingClientRect();
      return { gap: r.top - document.querySelector('.nav').getBoundingClientRect().bottom, top: r.top };
    });
    if (at === null) problems.push(`${w}x${h}  /record/divisions has no #v73 to land on`);
    else if (at.top > h) problems.push(`${w}x${h}  /record/divisions#v73 did not scroll to the row`);
    else if (at.gap < 0) problems.push(`${w}x${h}  /record/divisions#v73 lands ${Math.round(-at.gap)}px under the sticky nav`);
    await ctx.close();
  }
  return problems;
}

function checkServiceWorker() {
  const sw = path.join(ROOT, 'sw.js');
  if (!fs.existsSync(sw)) return ['sw.js missing from the build'];
  const bad = [];
  try {
    new (require('vm').Script)(fs.readFileSync(sw, 'utf8'), { filename: sw });
  } catch (e) {
    bad.push(`sw.js does not parse: ${e.message}`);
  }
  // activate deletes every cache whose name is not VERSION, so a missing or
  // unbumped VERSION is how a stale asset survives a deploy.
  if (!/const\s+VERSION\s*=\s*['"`][^'"`]+['"`]/.test(fs.readFileSync(sw, 'utf8')))
    bad.push('sw.js has no VERSION constant to key its cache on');
  return bad;
}

module.exports = { serve, CSP_PROBE, PAGES, ROOT };

if (require.main === module) (async () => {
  if (!fs.existsSync(ROOT)) { console.error(`verify: no build at ${ROOT}`); process.exit(1); }
  const swProblems = checkServiceWorker();
  for (const m of swProblems) console.log(`  SW        ${m}`);
  const browser = await chromium.launch();
  let overflow = 0, jsErrors = 0, taps = 0, contrast = 0, missing = 0, altMissing = 0, broken = 0, axeFails = 0, cspFails = 0, grids = 0;
  const report = [];
  const glued = new Set();

  // Four widths at a time, each in its own context: the widths share nothing
  // but the tallies, and one after another they took most of CI's time.
  const widths = [...VIEWPORTS];
  const sweep = async (width) => {
    // Playwright does not put service-worker script fetches through page.route,
    // so under interception every registration fails against a host that does
    // not exist and the browser logs it — 57 errors that say nothing about the
    // site. Verified separately on real HTTP: /sw.js serves 200 as
    // application/javascript, and the registration is wrapped in .catch()
    // anyway, so a failure there never reaches the page. Block it and let the
    // console channel carry only errors the site is actually responsible for.
    const ctx = await browser.newContext({
      viewport: { width, height: 900 }, deviceScaleFactor: 1, serviceWorkers: 'block',
    });
    const page = await ctx.newPage();
    let current = '';
    await page.addInitScript(CSP_PROBE);
    await serve(page, (p) => { broken++; report.push(`  BROKEN    ${width}px  ${current}  -> ${p}`); });
    page.on('pageerror', (e) => { jsErrors++; report.push(`  JS ERROR  ${width}px  ${current}  ${e.message}`); });
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      // Resource-load failures are already counted precisely above, by path;
      // the console copy is a duplicate with no URL in it. The 503 /api stubs
      // are deliberate, and the page is required to survive them.
      if (/Failed to load resource/.test(m.text())) return;
      jsErrors++; report.push(`  CONSOLE   ${width}px  ${current}  ${m.text()}`);
    });

    for (const p of PAGES) {
      current = p;
      const res = await page.goto('https://local.test' + p, { waitUntil: 'load' }).catch(() => null);
      if (!res || res.status() !== 200) { missing++; report.push(`  MISSING   ${width}px  ${p}`); continue; }
      await page.waitForTimeout(40);

      // Read violations now, before the sweep's own axe injection below — that
      // is tooling, not the site, and it goes in through CDP for that reason.
      for (const v of await page.evaluate(() => window.__csp || [])) {
        cspFails++; report.push(`  CSP       ${width}px  ${p}  ${v.directive} blocked ${v.blocked}${v.sample ? `  "${v.sample}"` : ''}`);
      }

      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (over > 0) { overflow++; report.push(`  OVERFLOW  ${width}px  ${p}  +${over}px`); }
      // A big numeral wider than its own stat runs into the next one without
      // widening the page, so the check above cannot see it: "99.9%" ran 77px
      // into its neighbour on /record at 1440 while this count read 0.
      for (const n of await page.evaluate(() => [...document.querySelectorAll('.stat .n')]
        .filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => `${n.textContent.trim()} +${n.scrollWidth - n.clientWidth}px`))) {
        overflow++; report.push(`  OVERFLOW  ${width}px  ${p}  numeral "${n}"`);
      }

      for (const t of await page.evaluate(TAP_PROBE)) { taps++; report.push(`  TAP       ${width}px  ${p}  ${t.w}x${t.h}  "${t.text}"`); }

      // Display can change with width (a link inline on desktop, a block on a
      // phone), so this runs at every width; each glue is reported once.
      for (const g of await page.evaluate(GLUE_PROBE)) {
        if (!glued.has(`${p} ${g}`)) { glued.add(`${p} ${g}`); report.push(`  GLUED     ${width}px  ${p}  "${g}"`); }
      }

      // A row that is shown must show every cell. The ledgers turn each row
      // into a block on a phone, and an empty cell hidden with display:none
      // left the row one cell short in the accessibility tree: on 312 member
      // rows a screen reader read every later value under the wrong column
      // header. axe builds its grid from the DOM, not from what is rendered,
      // so it passed. Visually hidden (clipped) is fine; not rendered is not.
      for (const g of await page.evaluate(() => [...document.querySelectorAll('tr')]
        .filter((tr) => tr.checkVisibility({ visibilityProperty: true }))
        .map((tr) => ({ tr, gone: [...tr.cells].filter((c) => !c.checkVisibility({ visibilityProperty: true })) }))
        .filter((x) => x.gone.length)
        .map((x) => `${x.tr.closest('table')?.getAttribute('aria-label') || x.tr.closest('table')?.caption?.textContent.trim().slice(0, 40) || 'table'}: ${x.gone.length} of ${x.tr.cells.length} cells hidden in "${x.tr.textContent.trim().replace(/\s+/g, ' ').slice(0, 40)}"`))) {
        grids++; report.push(`  GRID      ${width}px  ${p}  ${g}`);
      }

      // Contrast and axe run at a phone width and at 1280: a layout that
      // exists only on a phone (the ledgers as blocks) was audited by hand
      // until September 2026, because this ran at 1280 alone. Metadata does
      // not change with width; check it once.
      if (width === 390 || width === 1280) {
        // Judge content at rest. Below the fold, the scroll reveal holds each
        // .rv block at opacity 0 (which axe treats as hidden and SKIPS) or part
        // way through its fade (which it measures as a failure: "170B" on
        // /hand at 17% opacity). Reduced motion makes the site show every
        // block fully, as a reader who prefers it sees the page, so these
        // passes cover the whole page rather than what is above the fold.
        await page.emulateMedia({ reducedMotion: 'reduce' });
        for (const c of await page.evaluate(CONTRAST_PROBE)) { contrast++; report.push(`  CONTRAST  ${width}px  ${p}  ${c.ratio}:1 (needs ${c.need}) ${c.px}px  "${c.text}"`); }
        // axe-core catches the whole class of failures a geometry-and-colour
        // sweep cannot see: a scroll container the keyboard cannot reach, a
        // heading level skipped so the outline has a hole in it, content
        // stranded outside every landmark. All three were real here.
        // Evaluated through CDP rather than injected as a <script> tag: a tag
        // would be an unhashed inline script and the page's own CSP would
        // rightly refuse it. The probe above has already been read, so this
        // cannot be mistaken for a site violation either way.
        await page.evaluate(AXE);
        const violations = await page.evaluate(async () =>
          (await axe.run(document, { resultTypes: ['violations'] })).violations
            .map((v) => ({ id: v.id, impact: v.impact, help: v.help, n: v.nodes.length,
                           sample: v.nodes[0]?.html.slice(0, 110) })));
        for (const v of violations) {
          axeFails++;
          report.push(`  AXE       ${width}px  ${p}  [${v.impact}] ${v.id} × ${v.n} — ${v.help}\n              ${v.sample}`);
        }

        const alt = await page.evaluate(() => {
          const g = (s) => document.querySelector(s)?.getAttribute('content') || '';
          return { img: g('meta[property="og:image"]'), alt: g('meta[property="og:image:alt"]'), talt: g('meta[name="twitter:image:alt"]') };
        });
        if (width === 1280 && (!alt.alt || !alt.talt)) { altMissing++; report.push(`  OG ALT    ${p}  missing`); }
        await page.emulateMedia({ reducedMotion: 'no-preference' });
      }
    }
    await ctx.close();
    process.stdout.write(`  ${width}px ✓\n`);
  };
  await Promise.all(Array.from({ length: 4 }, async () => { while (widths.length) await sweep(widths.shift()); }));
  const navProblems = await checkNavigation(browser);
  for (const m of navProblems) report.push(`  NAV       ${m}`);
  await browser.close();

  if (report.length) console.log('\n' + report.join('\n'));
  console.log(`\n${PAGES.length} pages × ${VIEWPORTS.length} viewports (${320}→${2560})`);
  console.log(`  horizontal overflow      ${overflow}`);
  console.log(`  JS / console errors      ${jsErrors}`);
  console.log(`  undersized tap targets   ${taps}`);
  console.log(`  WCAG AA contrast fails   ${contrast}`);
  console.log(`  pages not served         ${missing}`);
  console.log(`  pages missing og alt     ${altMissing}`);
  console.log(`  broken references        ${broken}`);
  console.log(`  service-worker problems  ${swProblems.length}`);
  console.log(`  axe-core violations      ${axeFails}`);
  console.log(`  CSP violations           ${cspFails}`);
  console.log(`  glued words              ${glued.size}`);
  console.log(`  navigation problems      ${navProblems.length}`);
  console.log(`  broken table grids       ${grids}`);
  const bad = overflow + jsErrors + taps + contrast + missing + altMissing + broken + swProblems.length + axeFails + cspFails
    + glued.size + navProblems.length + grids;
  console.log(bad ? `\nverify: ${bad} issue(s)` : '\nverify: clean');
  process.exit(bad ? 1 : 0);
})();
