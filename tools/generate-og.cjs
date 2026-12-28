// Playwright is not in package.json (see verify.cjs); resolve whichever copy is
// installed. This used to require one sandbox's absolute path and nothing else,
// so the cards could only be redrawn on that one machine.
const { chromium } = (() => {
  for (const id of ['playwright', '@playwright/test', '/opt/node22/lib/node_modules/playwright']) {
    try { return require(id); } catch {}
  }
  throw new Error('generate-og: Playwright not found. Install it without saving: npm i --no-save playwright');
})();
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const ROOT=process.argv[2] || 'public', OUT=process.argv[3] || 'public/og';

// Every figure a card prints comes from the module the page prints it from:
// the record's compute(), getWater(), getTrade(), getProvinces(), the
// calculator's bill(), figures.ts and reads.ts. Cards used to type them, so
// rerunning this redrew the old numbers: the calculator card said $253B beside
// a page printing $254B, and the home card's 8.7x could never move with
// AQUASTAT. A figure from a moving source is DATED on the card, because a PNG
// cannot update itself and a dated figure stays true after the page moves on.
const loadTs = require('./load-ts.cjs');
const record = require('./record/load.cjs')();
// The year in the House, cut from the same snapshot by the same compute().
const y2026 = (() => { const { compute, inYear } = loadTs('record'); return compute(inYear(2026)); })();
// The closest vote of the session, drawn with the geometry /record/seat uses.
const seatArt = (() => {
  const { benchesOf } = loadTs('seat'), { plan } = loadTs('chamber');
  const p = plan(benchesOf(record.divisions.find((d) => d.n === record.summary.closest[0]), record), 560, 330, true);
  const sq = (s) => `<rect x="${s.x}" y="${s.y}" width="${p.size}" height="${p.size}" ${s.side === 'A' ? 'fill="none" stroke="#848484"' : 'fill="#fff"'}/>`;
  return `<svg style="position:absolute;right:68px;top:128px;z-index:2" width="560" height="330" viewBox="0 0 560 330">${p.slots.map(sq).join('')}<rect x="${p.you.x}" y="${p.you.y}" width="${p.you.size}" height="${p.you.size}" fill="#C8102E"/></svg>`;
})();
// Alberta's divisions as the page draws them: as wide as their vote, as tall as their share to remain.
const alberta = loadTs('alberta');
const albertaArt = (() => {
  const W = 430, H = 250, gap = 12, per = (W - 2 * gap) / alberta.SUMMARY.valid;
  let x = 0;
  const bars = alberta.AREAS.map((a) => {
    const out = a.divisions.map((d) => {
      const w = (d.votes[9][0] + d.votes[9][1]) * per, h = alberta.remain(d) * H, at = x.toFixed(2);
      x += w;
      return `<rect x="${at}" y="0" width="${(w - 1).toFixed(2)}" height="${H}" fill="#3A3A3A"/><rect x="${at}" y="${(H - h).toFixed(2)}" width="${(w - 1).toFixed(2)}" height="${h.toFixed(2)}" fill="#fff"/>`;
    }).join('');
    x += gap;
    return out;
  }).join('');
  return `<svg style="position:absolute;right:68px;top:150px;z-index:2" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${bars}<rect y="${H / 2 - 1}" width="${W}" height="2" fill="#000"/></svg>`;
})();
const { getWater, getTrade, getProvinces, tradeLead, tradeName } = loadTs('sources');
const { bill, big } = loadTs('calculator');
const { C5_RETAINED_GDP, N_RESORPTION, TAILINGS_SECURED_PCT, TAILINGS_SECURITY, WHEY_SURTAX, MERX_NATIONAL } = loadTs('figures');
const { READS, paperImprint } = loadTs('reads');

const CP_MONTHS=['Jan','Feb','Mar','Apr','May','June','July','Aug','Sept','Oct','Nov','Dec'];
const cpDate = iso => { const [y,m,d]=iso.split('-').map(Number); return `${d} ${CP_MONTHS[m-1]} ${y}`; };
const cpMonth = iso => { const [y,m]=iso.split('-').map(Number); return `${CP_MONTHS[m-1]} ${y}`; };
const quarter = iso => `Q${Math.floor((+iso.slice(5, 7) - 1) / 3) + 1} ${iso.slice(0, 4)}`;
const one = loc => new Intl.NumberFormat(loc, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/**
 * `live: false` marks a card whose source did not answer. Its last card is
 * kept rather than redrawn from a fallback, which could put an older figure on
 * the card than the one the page has shown since.
 */
async function buildCards(){
  const [water, trade, prov] = await Promise.all([getWater(), getTrade(), getProvinces()]);
  const ratio = one('en-CA').format(water.ratio), ratioFr = one('fr-CA').format(water.ratio);
  const lead = tradeLead(trade);
  const ab = prov.provinces.find(p => p.code === 'AB');
  const abDayOne = big(bill(ab.population, ab.gdp, { canadaPopulation: prov.canadaPopulation, buildBasePop: ab.population }).totLow);
  const words = READS.reduce((sum, r) => sum + r.words, 0).toLocaleString('en-CA');
  const frLine = 'Ce que nous détenons, et ce dont nous ne nous sommes jamais servis contre un voisin.';
  const frStatk = `l’eau douce, par personne, ${water.year}`;

  return [
 {slug:'home',      label:'A statement of Canadian character', title:'Northern\nTemper', live:water.live,
  line:'What we hold, and what we have never once used against a neighbour.', stat:`${ratio}×`, statk:`the fresh water, per person, ${water.year}`},
 {slug:'hand',      label:'Two · The Hand', title:'Look at\nthe hand',
  line:'170 billion barrels. 360 TWh. A hundred times the world uranium grade.', stat:'100×', statk:'uranium grade, Athabasca'},
 {slug:'math',      label:'Three · The Math', title:'The math of\nstaying together',
  line:'Both separation scenarios, costed against official figures.', stat:C5_RETAINED_GDP.display, statk:'per Canadian, per year'},
 {slug:'bloc',      label:'Four · The Bloc', title:'We are not\nleaving.', live:trade.allLive,
  line:'We are widening. And Statistics Canada can prove it, monthly.',
  stat: lead ? `+${Math.round(lead.changePct)}%` : `${Math.round(trade.usSharePct)}%`,
  statk: lead ? `exports to ${tradeName(lead.name)}, y/y, ${cpMonth(trade.asOf)}` : `to the US, ${cpMonth(trade.asOf)}`},
 {slug:'build',     label:'Five · The Build', title:'Not a\ndefensive crouch',
  line:'Refine our own crude. Power our own compute. Open the corridor.', stat:C5_RETAINED_GDP.display, statk:'per Canadian, already law'},
 {slug:'calculator',label:'Run the numbers yourself', title:'Pick a province.\nSee the bill.', live:prov.allLive,
  line:'Arithmetic on published figures. Every line shows its working.', stat:abDayOne, statk:`Alberta, day one, ${quarter(prov.popAsOf)}`},
 // Counted from the committed snapshot and dated: the snapshot moves after
 // every sitting day. Rerun this generator when the card should catch up.
 {slug:'record',    label:'The record', title:'How they\nactually voted',
  line:'Every division. Every ballot. Counted, not characterised.',
  stat:`${(record.summary.partyLine*100).toFixed(1)}%`, statk:`party-line, ${record.summary.divisions} divisions to ${cpDate(record.last)}`},
 {slug:'seat',      label:'The record · your seat', title:'Take\nyour seat', art:seatArt,
  line:'Real bills. Vote, and watch the House divide around you.', stat:'Yea or Nay', statk:'how would you have voted?',
  alt:'Northern Temper share card, black: \u201cTake your seat\u201d. The House of Commons divided to two sides, one white square for each member and one red square for you. Real bills. Vote, and watch the House divide around you.'},
 {slug:'alberta',   label:'The record \u00b7 Alberta', title:'Alberta\nchose Canada', art:albertaArt,
  line:'Every division, as wide as its vote.', stat:`${alberta.SUMMARY.stayed} of ${alberta.SUMMARY.divisions}`, statk:`divisions to remain, ${cpDate(alberta.HELD)}`},
 // The sum of every read's counted length (check-figures holds each to its article).
 {slug:'read',      label:'The reads', title:"Read the\nhomework",
  line:'Every claim, laid out in full, with sources.', stat:words, statk:'words, sourced'},
 {slug:'support',   label:'The colophon', title:'What this cost.\nWhat it is for.',
  line:'Public domain. Nothing here is behind a payment.', stat:'CC0', statk:'no permission needed'},
 {slug:'join',      label:'The coalition', title:'Put your name\nbehind one country',
  line:'No account. No fee. Free to leave whenever you like.', stat:'∅', statk:'nothing to sign'},
 // Gander's aircraft on 11 September 2001 (Town of Gander: 34 commercial, 4
 // military). A count from a finished day; nothing moves it.
 {slug:'an-honourable-house', label:'A speech, with receipts', title:'An honourable\nhouse',
  line:'There was a free ride. We\u00a0were\u00a0driving.', stat:'38', statk:'planes to Gander, a town of ten thousand'},
 // The Global Risk Institute's 2024 study, the share of Canadian pension
 // infrastructure held at home; one study's figure, named on the page.
 // Counted from the snapshot cut to 2026 and dated, like the record card.
 {slug:'the-house-in-2026', label:'The record, counted', title:'The House\nin 2026',
  line:`${y2026.summary.divisions} recorded divisions. Every ballot, counted one way.`,
  stat:`${y2026.summary.neverBroke} of ${y2026.summary.rated}`, statk:`members never broke with their party, to ${cpDate(y2026.last)}`},
 {slug:'the-model-comes-home', label:paperImprint(8), title:'The model\ncomes home',
  line:'Canada built the way the world owns roads and power with its savings. Bring it home.',
  stat:'7%', statk:'of Canadian pension infrastructure, at home'},
 // Goldsboro, 1961: four safeguards, three gone, one held (Jones memo,
 // Sandia's own history). A count from a 1969 document; nothing moves it.
 {slug:'the-last-switch', label:paperImprint(7), title:'The last\nswitch',
  line:'Nuclear weapons have crashed, burned, fallen and sunk since 1950. The record starts over Canada.',
  stat:'1 of 4', statk:'safeguards still holding, Goldsboro, North Carolina, 1961'},
 // MERX's National plan, from figures.ts, dated to the day it was read: a
 // vendor's price list moves and a PNG cannot.
 {slug:'the-notice-is-free', label:paperImprint(6), title:'The notice\nis free',
  line:'The work is not. A private company holds the file for public work, and a Canadian firm pays to read it.',
  stat:MERX_NATIONAL.display, statk:`a year to read the country's tenders, ${MERX_NATIONAL.period}`},
 // The surtax rate from figures.ts, with the day it took effect: the figure
 // the whole paper turns on, and one an order can lift.
 {slug:'the-protein-leaves-as-water', label:paperImprint(5), title:'The protein\nleaves as water',
  line:'It comes back as a bill. A plan to dry Canadian whey in Canada: one skid, beside a vat, not a new factory.',
  stat:WHEY_SURTAX.display, statk:`surtax on the powder we buy back, ${WHEY_SURTAX.period}`},
 // Three locks is the paper's own frame (ownership, keys, people); no source moves it.
 {slug:'under-the-shield', label:paperImprint(4), title:'Under\nthe Shield',
  line:'A Canadian address is not a Canadian key. How the pieces could fit.',
  stat:'3', statk:'locks: who owns it, who holds the keys, who gets in'},
 // The co-op refinery's capacity is a published figure with no next edition
 // (CKOM, June 2025); the label is the register's derived imprint.
 {slug:'common-barrel', label:paperImprint(3), title:'Common\nBarrel',
  line:'We ship the barrel south and buy the fuel back. A proposal to own the refinery instead, together.',
  stat:'130,000', statk:'barrels a day, owned by the people who use it'},
 // The share is computed from the two MFSP figures in figures.ts and dated to
 // their period, because a PNG cannot update itself when the AER does.
 {slug:'the-waiting-discount', label:paperImprint(2), title:'The waiting\ndiscount',
  line:'Sixty years of tailings. The ponds are cheaper to keep than to clean, and here is the arithmetic.',
  stat:`${TAILINGS_SECURED_PCT.toFixed(1)}%`, statk:`of the cleanup bill, secured, ${TAILINGS_SECURITY.period}`},
 {slug:'the-warning-label', label:paperImprint(1), title:'The warning\nlabel',
  line:'What a British law from 1887 can tell Canada about the China panic.', stat:'139', statk:'years of warning labels'},
 {slug:'the-red-is-the-work', label:'A reading of the leaf', title:'The red\nis the work',
  line:'Not a leaf giving up. A tree getting ready for a long winter, on purpose.', stat:N_RESORPTION.display, statk:'of the nitrogen, taken back first'},
 {slug:'the-closed-loop', label:'NPSI · Working Paper No. 6', title:'The Closed\nLoop',
  line:'Korea holds the silicon. Canada holds the power.', stat:'37 GW', statk:'Hydro-Québec capacity'},
 {slug:'the-vertical-squeeze', label:'Fit For Gov · Dossier', title:'The Vertical\nSqueeze',
  line:'The most responsibility, the least revenue.', stat:'8¢', statk:'of every tax dollar'},
 {slug:'changed-my-mind', label:'An honest account', title:'I campaigned\nagainst this man',
  line:'A Conservative campaigner did the homework and changed his mind.', stat:'1', statk:'mind changed'},
 {slug:'two-leaders', label:'A governance reading', title:'Two leaders\nbeat the wave',
  line:'Anti-incumbent anger flattened the West. Two are the exceptions.', stat:'2/7', statk:'G7 exceptions'},
 {slug:'honest-answer', label:'The record, set straight', title:'One question.\nSeven leaders.',
  line:'The viral recession quiz, answered with every official figure.', stat:'7', statk:'statistics offices'},
 {slug:'sources',   label:'The receipts', title:'Every figure.\nEvery source.',
  line:'Table number, reference period, and the endpoint serving it. Open them yourself.',
  stat:'0', statk:'keys or logins needed'},
 // The French page is not a translation, so it does not get the English card.
 // Typographic apostrophes throughout — a straight quote is the fastest tell.
 {slug:'fr',        label:'Une affirmation du caractère canadien', title:'La trempe\ndu Nord', live:water.live,
  line:frLine, stat:`${ratioFr}×`, statk:frStatk,
  alt:'Carte de partage Northern Temper, sur fond noir, avec la marque aux deux ours : '
    + `« La trempe du Nord ». ${frLine} ${ratioFr}× ${frStatk}.`},
  ];
}

const bear = fs.readFileSync(path.join(ROOT,'marks/nt-bear-dual.svg'),'utf8');
const fontCss = ['Oswald-700','Oswald-600','Inter-400','Inter-500'].map(f=>{
  const b=fs.readFileSync(path.join(ROOT,'fonts',f+'.woff2')).toString('base64');
  const [fam,w]=f.split('-');
  return `@font-face{font-family:'${fam}';font-weight:${w};font-display:block;src:url(data:font/woff2;base64,${b}) format('woff2')}`;
}).join('\n');

// The taller shapes scale the type with them, so a square card reads as a
// square card rather than the wide one with a hole in the middle. k is 1 at
// 1200x630, so the share cards themselves are byte-for-byte what they were.
const page = (c, w = 1200, h = 630) => { const k = h >= 1200 ? 1.5 : h >= 900 ? 1.25 : 1; const px = (n) => Math.round(n * k) + 'px'; return `<!doctype html><meta charset="utf-8"><style>
${fontCss}
*{margin:0;padding:0;box-sizing:border-box}
body{width:${w}px;height:${h}px;background:#000;color:#fff;font-family:'Inter',sans-serif;overflow:hidden;position:relative}
.grain{position:absolute;inset:0;opacity:.16;mix-blend-mode:overlay;pointer-events:none;
 background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.82' numOctaves='3'/></filter><rect width='160' height='160' filter='url(%23n)' opacity='.55'/></svg>")}
.aurora{position:absolute;inset:-20% -10% auto -10%;height:75%;filter:blur(40px);
 background:radial-gradient(60% 60% at 20% 20%,rgba(122,155,176,.20),transparent 70%),radial-gradient(50% 50% at 78% 12%,rgba(200,16,46,.16),transparent 72%)}
.wrap{position:relative;z-index:2;padding:62px 68px;height:100%;display:flex;flex-direction:column}
.lbl{font-family:'Oswald';font-weight:600;font-size:19px;letter-spacing:.3em;text-transform:uppercase;color:#D4425A}
.rule{height:4px;width:72px;background:#C8102E;margin:22px 0 30px}
h1{font-family:'Oswald';font-weight:700;font-size:${px(c.title.length>26?76:92)};line-height:.92;text-transform:uppercase;letter-spacing:-.005em;white-space:pre-line}
.line{font-size:${px(25)};line-height:1.35;color:#D8D8D8;margin-top:${px(26)};max-width:22ch;font-weight:500}
.foot{margin-top:auto;display:flex;align-items:flex-end;justify-content:space-between;gap:40px}
.mark{display:flex;flex-direction:column;gap:16px}
.bear{width:${px(250)};color:#fff;opacity:.95}
.bear svg{width:100%;height:auto;display:block}
.stat{text-align:right}
.sn{font-family:'Oswald';font-weight:700;font-size:${px(78)};line-height:.84;color:#C8102E;letter-spacing:-.02em}
.sk{font-family:'Oswald';font-weight:600;font-size:16px;letter-spacing:.2em;text-transform:uppercase;color:#9A9A9A;margin-top:12px}
.url{font-family:'Oswald';font-weight:600;font-size:17px;letter-spacing:.28em;text-transform:uppercase;color:#9A9A9A}
</style>
<div class="aurora"></div><div class="grain"></div>${c.art || ''}
<div class="wrap">
  <div class="lbl">${c.label}</div>
  <div class="rule"></div>
  <h1>${c.title}</h1>
  <div class="line">${c.line}</div>
  <div class="foot">
    <div class="mark">
      <div class="bear">${bear}</div>
      <div class="url">northerntemper.ca</div>
    </div>
    <div class="stat"><div class="sn">${c.stat}</div><div class="sk">${c.statk}</div></div>
  </div>
</div>`; };


/**
 * og:image:alt, derived from the card rather than written twice.
 *
 * Every card carries a headline, a sentence of argument and a figure. A
 * screen reader that is handed only "two polar bears" gets the branding and
 * none of the point, so the alt text says what the card actually says. It is
 * generated here because hand-maintained alt text drifts from the image the
 * moment a card is re-worded, and nothing would catch it.
 */
function altFor(c){
  if (c.alt) return c.alt;                       // a card may override, e.g. to stay in French
  const title = c.title.replace(/\n/g, ' ');
  const stop = /[.!?\u2026]$/.test(title) ? '' : '.';   // no doubled full stop after the quote
  return `Northern Temper share card, black with the two-bear mark \u2014 ${c.label}: `
       + `\u201c${title}\u201d${stop} ${c.line} ${c.stat}, ${c.statk}.`;
}

/** slug -> hashed public path, filled in as each card is written. */
const hashed = {};

/**
 * Article images in the three shapes Google asks for. Its Article guidance
 * recommends "multiple high-resolution images ... with the following aspect
 * ratios: 16x9, 4x3, and 1x1"; handed only the 1.91:1 share card, a carousel
 * or a phone layout crops it, and a card that is mostly words loses words.
 * So every read gets the same card drawn at each shape, the layout letting
 * the footer fall to the bottom of whatever height it is given. Hashed only:
 * nothing in the wild links to them, and schema.ts lists them in `image`.
 */
const SHAPES = { '16x9': [1200, 675], '4x3': [1200, 900], '1x1': [1200, 1200] };
const READ_SLUGS = new Set(READS.map((r) => r.slug));
/** slug -> { shape: hashed path }, for the reads. */
const variants = {};
/** slug -> alt text of a card kept from the last run because its source was down. */
const kept = {};
const MANIFEST = path.join(__dirname, '..', 'src', 'lib', 'og-manifest.json');
const previous = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : {};

/**
 * One manifest carrying both the hashed URL and the alt text, keyed by the
 * stable path a page asks for. Pages keep writing ogImage="/og/home.png" and
 * never learn about the hash; Base.astro resolves it. Generated, so neither
 * half can drift from the card it describes.
 */
function writeManifest(CARDS){
  const manifest = { '/og.png': {
    src: '/og.png',
    alt: 'Northern Temper share card, black with the two-bear mark, beneath the words Northern Temper.',
  } };
  for (const c of CARDS) {
    manifest['/og/' + c.slug + '.png'] = {
      src: hashed[c.slug] || ('/og/' + c.slug + '.png'), alt: kept[c.slug] ?? altFor(c),
      ...(variants[c.slug] ? { variants: variants[c.slug] } : {}),
    };
  }
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  console.log('  src/lib/og-manifest.json'.padEnd(34) + Object.keys(manifest).length + ' entries');
}

(async()=>{
  const CARDS=await buildCards();
  const b=await chromium.launch();
  const ctx=await b.newContext({viewport:{width:1200,height:630},deviceScaleFactor:1});
  const p=await ctx.newPage();
  for(const c of CARDS){
    const last = previous['/og/' + c.slug + '.png'];
    if (c.live === false && last && last.src !== '/og/' + c.slug + '.png' && fs.existsSync(path.join(ROOT, last.src))) {
      hashed[c.slug] = last.src;
      kept[c.slug] = last.alt;
      if (last.variants) {
        variants[c.slug] = last.variants;
        for (const [k, v] of Object.entries(last.variants)) hashed[`${c.slug}-${k}`] = v;
      }
      console.log(`  ${last.src.slice(1)}`.padEnd(34) + 'kept: its source is not responding');
      continue;
    }
    await p.setContent(page(c),{waitUntil:'load'});
    await p.evaluate(()=>document.fonts.ready);
    await p.waitForTimeout(120);
    // Write the canonical name first, then a COPY under a content hash.
    //
    // LinkedIn — and every platform that mirrors OG images rather than hot-
    // linking them — caches by URL and rehosts the bytes on its own CDN. Post
    // Inspector proved it: re-scraping northerntemper.ca refreshed the title
    // and description but kept serving an 11× card from media.licdn.com, at a
    // path that had not changed. Re-scraping cannot fix that; only a different
    // URL can. Hashing the filename means the URL changes exactly when the
    // image does, which is the only version of this that nobody has to
    // remember to do.
    //
    // The unhashed copy stays so that links already in the wild keep resolving
    // to something rather than 404ing. Nothing on the site references it.
    const base = path.join(OUT, c.slug + '.png');
    await p.screenshot({ path: base });
    const bytes = fs.readFileSync(base);
    const hash = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 8);
    hashed[c.slug] = `/og/${c.slug}.${hash}.png`;
    fs.writeFileSync(path.join(OUT, `${c.slug}.${hash}.png`), bytes);
    console.log(`  og/${c.slug}.${hash}.png`.padEnd(34) + Math.round(bytes.length / 1024) + 'KB');
    if (READ_SLUGS.has(c.slug)) {
      variants[c.slug] = {};
      for (const [k, [w, h]] of Object.entries(SHAPES)) {
        await p.setViewportSize({ width: w, height: h });
        await p.setContent(page(c, w, h), { waitUntil: 'load' });
        await p.evaluate(() => document.fonts.ready);
        await p.waitForTimeout(120);
        const vb = await p.screenshot();
        const vh = crypto.createHash('sha256').update(vb).digest('hex').slice(0, 8);
        // slug-shape.hash.png, so the immutable-cache rule in vercel.json
        // (/og/([a-z0-9-]+\\.[0-9a-f]+)\\.png) covers these too.
        const name = `${c.slug}-${k}.${vh}.png`;
        fs.writeFileSync(path.join(OUT, name), vb);
        hashed[`${c.slug}-${k}`] = variants[c.slug][k] = `/og/${name}`;
      }
      await p.setViewportSize({ width: 1200, height: 630 });
      console.log(`  og/${c.slug}-{16x9,4x3,1x1}`.padEnd(34) + 'drawn');
    }
  }
  await b.close();
  pruneStaleHashes();
  writeManifest(CARDS);
})();

/** Drop hashed cards from earlier runs so the folder does not accumulate. */
function pruneStaleHashes(){
  const keep = new Set(Object.values(hashed).map((u) => path.basename(u)));
  let dropped = 0;
  for (const f of fs.readdirSync(OUT)) {
    if (/^.+\.[0-9a-f]{8}\.png$/.test(f) && !keep.has(f)) { fs.unlinkSync(path.join(OUT, f)); dropped++; }
  }
  if (dropped) console.log('  pruned stale hashed cards'.padEnd(34) + dropped);
}
