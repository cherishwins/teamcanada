#!/usr/bin/env node
/**
 * THE RECORD — what each bill does, in Parliament's own words.
 *
 *     src/data/record/bills-<session>.json
 *
 * /record/seat asks a reader to vote on bills the House has voted on. A
 * question has to describe the bill, and a description written here would be
 * the first editorial sentence on the record. It does not have to be written:
 * every bill is printed with a "Summary", drafted for Parliament, that says
 * what it does without arguing for it. This fetches that text and stores it
 * word for word.
 *
 * The text is the one the House had in front of it at second reading: the
 * first-reading print for a Commons bill, and for a Senate bill the print as
 * passed by the Senate. A supply bill is introduced and passed in one day, so
 * it has no first-reading print and the third-reading one is read instead.
 * A print with no Summary is recorded as words: 0, so it is never mistaken for
 * a failed fetch.
 *
 * Incremental and polite: one bill is about three requests, once, and never
 * again. parl.ca answers 403 at random to requests that come quickly, so it
 * waits between them and retries with a longer wait. A bill it cannot read is
 * left out with a warning and tried again on the next run; the page counts
 * what it holds and says when one is missing. Node's built-ins only, because
 * the job in record.yml that can push to main installs nothing.
 *
 *   node tools/record/bills.cjs            # fetch what is missing
 *   node tools/record/bills.cjs --digest   # sha256 of the file
 */
const fs = require('fs');
const path = require('path');
const { currentSnapshotPath } = require('./validate.cjs');

const { file, session } = currentSnapshotPath();
const OUT = path.join(path.dirname(file), `bills-${session}.json`);
/** Longer summaries are counted, not stored: C-43's runs to 4,293 words. */
const MAX_WORDS = 150;
const UA = 'Mozilla/5.0 (compatible; public-record-reader)';
const PAUSE = 1500;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (process.argv.includes('--digest')) {
  console.log(require('crypto').createHash('sha256').update(fs.existsSync(OUT) ? fs.readFileSync(OUT) : '').digest('hex'));
  process.exit(0);
}

async function get(url, tries = 5) {
  for (let i = 0; i < tries; i++) {
    await sleep(PAUSE * (i + 1));
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20_000) });
      if (r.ok) return await r.text();
      if (r.status === 404) return null;
    } catch { /* a timeout or a reset: try again */ }
  }
  throw new Error(`no answer from ${url}`);
}

const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s) => s.replace(/<[^>]+>/g, ' ')
  .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENTITY[e] ?? m))
  .replace(/\s+/g, ' ').replace(/ ([.,;:)\]])/g, '$1').replace(/([([]) /g, '$1').replace(/,(?=\d{4}\b)/g, ', ').trim();

/** The Summary as blocks: { t } for a paragraph, { l: "(a)", t } for a lettered item. */
function summaryOf(xml) {
  const m = xml.match(/<Summary\b[^>]*>([\s\S]*?)<\/Summary>/);
  if (!m) return [];
  return [...m[1].matchAll(/(?:<Label>([\s\S]*?)<\/Label>\s*)?<Text\b[^>]*>([\s\S]*?)<\/Text>/g)]
    .map(([, l, t]) => (l ? { l: plain(l), t: plain(t) } : { t: plain(t) })).filter((b) => b.t);
}

async function read(bill) {
  const meta = JSON.parse(await get(`https://api.openparliament.ca/bills/${session}/${bill}/?format=json`));
  let text = '', xmlPath;
  for (const stage of bill[0] === 'S' ? ['third-reading'] : ['first-reading', 'third-reading']) {
    text = `https://www.parl.ca/DocumentViewer/en/${session}/bill/${bill}/${stage}`;
    xmlPath = (await get(text))?.match(/\/Content\/Bills\/[^"']+_E\.xml/i)?.[0];
    if (xmlPath) break;
  }
  if (!xmlPath) throw new Error(`no text at ${text}`);
  const xml = await get(`https://www.parl.ca${xmlPath}`);
  if (!xml || !/<Bill\b/.test(xml)) throw new Error(`${xmlPath} is not a bill`);
  const summary = summaryOf(xml);
  const words = summary.reduce((a, b) => a + b.t.split(' ').length, 0);
  return {
    title: meta.name.en, short: meta.short_title?.en || null,
    sponsor: meta.sponsor_politician_url?.replace(/^\/politicians\/|\/$/g, '') || null,
    text, words, ...(words && words <= MAX_WORDS ? { summary } : {}),
  };
}

(async () => {
  const snap = JSON.parse(fs.readFileSync(file, 'utf8'));
  const have = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { session, maxWords: MAX_WORDS, bills: {} };
  const wanted = [...new Set(snap.votes.filter((v) => v.bill && /^2nd reading of /.test(v.desc)).map((v) => v.bill))];
  let added = 0;
  for (const bill of wanted.filter((b) => !have.bills[b])) {
    try { have.bills[bill] = await read(bill); added++; console.log(`  ${bill}  ${have.bills[bill].words} words`); }
    catch (e) { console.log(`::warning::bills: ${bill} not read (${e.message}); the next run tries again`); }
  }
  if (added) {
    const bills = Object.fromEntries(Object.entries(have.bills).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })));
    fs.writeFileSync(OUT, JSON.stringify({ session, maxWords: MAX_WORDS, bills }, null, 1) + '\n');
  }
  console.log(`bills ${session}: ${wanted.length} bills voted on at second reading, ${Object.keys(have.bills).length} read, ${added} new → ${OUT}`);
})().catch((e) => { console.error('bills fetch failed:', e.message); process.exit(1); });
