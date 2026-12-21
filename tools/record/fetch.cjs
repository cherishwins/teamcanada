#!/usr/bin/env node
/**
 * THE RECORD — the fetcher.
 *
 * Every recorded division of a session of the House of Commons, every
 * member's ballot, and the party each member sat for ON THE DAY OF THE VOTE,
 * from OpenParliament.ca (keyless), written as one compact snapshot the site
 * builds from:
 *
 *     src/data/record/<session>.json
 *
 * The snapshot is COMMITTED. The build never touches the network for this:
 * a page that renders 60,000 ballots cannot depend on a volunteer-run API
 * answering during every Vercel build, and hammering that API on every
 * preview deploy would be rude. Freshness comes from
 * .github/workflows/record.yml, which runs this daily, fetches only the
 * divisions the snapshot does not have yet, builds the site to prove the new
 * data renders, and commits the delta.
 *
 * Polite by construction: sequential, an honest User-Agent with a contact,
 * a pause between requests, retries with backoff, and incremental — a run
 * with nothing new makes about three requests.
 *
 *   node tools/record/fetch.cjs                     # incremental refresh
 *   node tools/record/fetch.cjs --count             # print the division count
 *   node tools/record/fetch.cjs --digest            # sha256 of the snapshot, `fetched` aside
 *   node tools/record/fetch.cjs 45-1 --from-raw f   # convert a raw dump (spike)
 *
 * The session is named in ONE place: the snapshot src/lib/record.ts imports.
 * It used to be typed six times, and when Parliament is prorogued or
 * dissolved the next session's divisions go to a session nobody asks for:
 * the daily run would report "0 new" and success for ever. So every run first
 * asks OpenParliament for its newest division, and if that belongs to another
 * session it FAILS, which is how the owner finds out. Starting the next
 * session is a decision (what /record shows when a new session has three
 * divisions), not something a bot should do on its own.
 *
 * Snapshot shape (kept flat so tools/record/analyse.cjs and src/lib/record.ts
 * can both read it without a library):
 *
 *   members[i]      { id, name, party, riding, province }   party/riding = latest
 *   memberships[]   { m, party, from, to }                  m = index into members
 *   votes[]         { n, date, desc, bill, result, yea, nay, paired, ballots, pairedVoted? }
 *   votes[].pairedVoted  paired members who also cast a Yea or Nay, which the
 *                   House counts in both columns (absent when none)
 *   votes[].ballots one character per member index:
 *                   Y yea · N nay · P paired · A recorded as "didn't vote" ·
 *                   - no ballot on record (not a member that day)
 */
const fs = require('fs');
const path = require('path');

const { validate, currentSnapshotPath } = require('./validate.cjs');
const SESSION = /^\d+-\d+$/.test(process.argv[2] || '') ? process.argv[2] : currentSnapshotPath().session;
const FROM_RAW = (() => { const i = process.argv.indexOf('--from-raw'); return i > 0 ? process.argv[i + 1] : null; })();
const OUT = path.join('src', 'data', 'record', `${SESSION}.json`);
const BASE = 'https://api.openparliament.ca';
const UA = 'northerntemper.ca/record (contact: jesse@northerntemper.ca)';
const PAUSE = 150;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CODE = { Yes: 'Y', No: 'N', Paired: 'P', "Didn't vote": 'A' };

async function get(p, tries = 3) {
  const url = BASE + p + (p.includes('?') ? '&' : '?') + 'format=json';
  for (let i = 0; i < tries; i++) {
    try {
      // A hung connection must fail this attempt, not hold the job for undici's
      // five-minute defaults (three attempts, per request, sequentially).
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', 'API-Version': 'v1' }, signal: AbortSignal.timeout(20_000) });
      if (r.status === 429 || r.status >= 500) throw new Error('HTTP ' + r.status);
      if (!r.ok) return null;
      await sleep(PAUSE);
      return await r.json();
    } catch (e) {
      if (i === tries - 1) throw e;
      await sleep(1000 * 2 ** i);
    }
  }
}
async function all(p) {
  const out = [];
  let next = p + (p.includes('?') ? '&' : '?') + 'limit=500';
  while (next) {
    const r = await get(next.replace(/[?&]format=json/, ''));
    out.push(...r.objects);
    next = r.pagination.next_url;
  }
  return out;
}

/** Load the snapshot, or start one. */
function load() {
  if (fs.existsSync(OUT)) return JSON.parse(fs.readFileSync(OUT, 'utf8'));
  const [parliament, sessionNumber] = SESSION.split('-').map(Number);
  return { session: SESSION, parliament, sessionNumber, fetched: null, source: BASE + '/', members: [], memberships: [], votes: [] };
}

/** Member index by OpenParliament slug, adding new members as they appear. */
function indexer(snap) {
  const byId = new Map(snap.members.map((m, i) => [m.id, i]));
  return (id, info) => {
    if (!byId.has(id)) { byId.set(id, snap.members.length); snap.members.push({ id, name: info?.name || id, party: info?.party || null, riding: info?.riding || null, province: info?.province || null }); }
    else if (info) Object.assign(snap.members[byId.get(id)], info);
    return byId.get(id);
  };
}
const slug = (url) => url.replace(/^\/politicians\//, '').replace(/\/$/, '');

/**
 * One row per OpenParliament membership URL. The URL is kept so an incremental
 * run recognises a membership it already has from the ballot alone, without a
 * request — otherwise every new division would cost ~340 membership fetches.
 */
function addMembership(snap, m, party, from, to, url) {
  const hit = snap.memberships.find((x) => (url && x.url === url) || (x.m === m && x.party === party && x.from === from));
  if (hit) Object.assign(hit, { to, url: url || hit.url });
  else snap.memberships.push({ m, party, from, to, url });
}

/** Write with members sorted by name and votes by number, ballots re-indexed. */
function save(snap) {
  const order = snap.members.map((_, i) => i).sort((a, b) => snap.members[a].name.localeCompare(snap.members[b].name, 'en-CA'));
  const remap = new Map(order.map((old, neu) => [old, neu]));
  const members = order.map((i) => snap.members[i]);
  const memberships = snap.memberships.map((x) => ({ ...x, m: remap.get(x.m) })).sort((a, b) => a.m - b.m || a.from.localeCompare(b.from));
  const votes = snap.votes.map((v) => {
    const b = Array(members.length).fill('-');
    for (let i = 0; i < v.ballots.length; i++) if (v.ballots[i] !== '-') b[remap.get(i)] = v.ballots[i];
    return { ...v, ballots: b.join('') };
  }).sort((a, b) => a.n - b.n);
  const out = { ...snap, members, memberships, votes };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out));
  return out;
}

(async () => {
  const t0 = Date.now();
  const snap = load();
  if (process.argv.includes('--count')) { console.log(snap.votes.length); return; }
  // record.yml builds and sweeps in a job with no push rights, then fetches
  // again in the job that has them. The two must be the same snapshot; the
  // time it was fetched is the one field that may differ.
  if (process.argv.includes('--digest')) {
    const { fetched, ...rest } = snap;
    console.log(require('crypto').createHash('sha256').update(JSON.stringify(rest)).digest('hex'));
    return;
  }
  const idx = indexer(snap);
  const known = new Set(snap.votes.map((v) => v.n));

  if (FROM_RAW) {
    // Convert the spike's raw dump (tools/record/fetch.cjs, first version) without refetching.
    const raw = JSON.parse(fs.readFileSync(FROM_RAW, 'utf8'));
    for (const [u, p] of Object.entries(raw.politicians)) idx(slug(u), { name: p.name, party: p.party, riding: p.riding, province: p.province });
    for (const [url, m] of Object.entries(raw.memberships)) if (!m.missing) addMembership(snap, idx(slug(m.politician)), m.party, m.start, m.end, url);
    for (const v of raw.votes) {
      if (known.has(v.number)) continue;
      const b = Array(snap.members.length).fill('-');
      for (const [pol, , ballot] of raw.ballots[v.number] || []) { const i = idx(slug(pol)); while (b.length <= i) b.push('-'); b[i] = CODE[ballot] || '-'; }
      snap.votes.push({ n: v.number, date: v.date, desc: v.description, bill: v.bill ? v.bill.replace(/^\/bills\/[^/]+\//, '').replace(/\/$/, '') : null, result: v.result, yea: v.yea, nay: v.nay, paired: v.paired, ballots: b.join('') });
    }
    snap.fetched = raw.fetched_at || new Date().toISOString();
  } else {
    // 0. Is this still the session the House is sitting in?
    const newest = (await get('/votes/?limit=1'))?.objects?.[0];
    if (newest && newest.session !== SESSION) {
      console.error(`record: OpenParliament's newest division is ${newest.session} no. ${newest.number} (${newest.date}); the snapshot is ${SESSION}.`);
      console.error('A new session has begun. Decide how /record presents it, then point src/lib/record.ts at a new snapshot and run this with the new session.');
      process.exit(1);
    }
    // 1. Which divisions exist now? Fetch only the ones the snapshot lacks.
    const list = await all(`/votes/?session=${SESSION}`);
    const fresh = list.filter((v) => !known.has(v.number));
    console.log(`record ${SESSION}: ${list.length} divisions on record, ${known.size} in the snapshot, ${fresh.length} new`);
    for (const v of fresh) {
      const ballots = await all(`/votes/ballots/?vote=${encodeURIComponent(v.url)}`);
      const b = Array(snap.members.length).fill('-');
      for (const x of ballots) {
        const id = slug(x.politician_url);
        const i = idx(id);
        while (b.length <= i) b.push('-');
        b[i] = CODE[x.ballot] || '-';
        // Party on the day: resolve the membership once per membership URL.
        const mu = x.politician_membership_url;
        if (!snap.memberships.some((m) => m.url === mu)) {
          const mem = await get(mu);
          // A membership that cannot be read leaves this ballot with no party
          // to score against. Fail the run (nothing is written) and retry
          // tomorrow, rather than save a hole that is never refetched.
          if (!mem) throw new Error(`membership ${mu} for ${id} in division ${v.number} could not be read`);
          {
            addMembership(snap, i, mem.party?.short_name?.en || null, mem.start_date, mem.end_date, mu);
            Object.assign(snap.members[i], { party: mem.party?.short_name?.en || snap.members[i].party, riding: mem.riding?.name?.en || snap.members[i].riding, province: mem.riding?.province || snap.members[i].province });
          }
        }
      }
      const row = { n: v.number, date: v.date, desc: v.description.en, bill: v.bill_url ? v.bill_url.replace(/^\/bills\/[^/]+\//, '').replace(/\/$/, '') : null, result: v.result, yea: v.yea_total, nay: v.nay_total, paired: v.paired_total, ballots: b.join('') };
      // A paired member who still voted. The House lists such a member twice,
      // once in the Yea or Nay column and once among the paired, and counts
      // both, so its paired total runs one ahead of the paired ballots.
      // OpenParliament carries the Yea or Nay. Ten divisions from October to
      // December 2026 did this (Aboultaif in 246-250, Sarai in 241-242,
      // Dabrusin, Belanger, Lauzon), each confirmed in the House's own XML at
      // ourcommons.ca/members/en/votes/45/1/N/xml. Recorded only when Yea and
      // Nay already match their totals, so a dropped vote cannot hide here.
      const tally = { Y: 0, N: 0, P: 0 };
      for (const ch of row.ballots) if (ch in tally) tally[ch]++;
      if (tally.Y === row.yea && tally.N === row.nay && tally.P < row.paired) row.pairedVoted = row.paired - tally.P;
      snap.votes.push(row);
    }
    // OpenParliament lists divisions newest first; the snapshot and the
    // validator number them oldest first. Unsorted, every run with two or more
    // new divisions failed validation (26 Nov to 19 Dec 2026, 76 divisions).
    snap.votes.sort((a, b) => a.n - b.n);
    // 2. Names for anyone new.
    for (const m of snap.members) if (m.name === m.id) { const p = await get(`/politicians/${m.id}/`); if (p) m.name = p.name; }
    // 3. Party and riding for anyone who has left the House. OpenParliament's
    //    politician record carries no current party or riding for a former
    //    member, and the snapshot's first import took both from there, so twelve
    //    members, the most dissenting one among them, showed a dash in every
    //    column. Their last membership still names both. One request per such
    //    member, once: a filled riding is never fetched again.
    let repaired = 0;
    for (const [i, m] of snap.members.entries()) {
      if (m.riding) continue;
      const last = snap.memberships.filter((x) => x.m === i && x.url).sort((a, b) => (a.from < b.from ? 1 : -1))[0];
      const mem = last && (await get(last.url));
      if (mem?.riding) {
        Object.assign(m, { party: mem.party?.short_name?.en || m.party, riding: mem.riding.name?.en || null, province: mem.riding.province || null });
        repaired++;
      }
    }
    if (repaired) console.log(`record ${SESSION}: filled party and riding for ${repaired} member(s) from their last membership`);
    if (fresh.length) snap.fetched = new Date().toISOString();
  }

  // Nothing is written unless the whole snapshot adds up (tools/record/validate.cjs).
  const problems = validate(snap);
  if (problems.length) {
    console.error(`record ${SESSION}: not saved, ${problems.length} problem(s):`);
    for (const p of problems.slice(0, 20)) console.error(`  ✗ ${p}`);
    process.exit(1);
  }
  const out = save(snap);
  const ballots = out.votes.reduce((a, v) => a + [...v.ballots].filter((c) => c !== '-').length, 0);
  console.log(`record ${SESSION}: ${out.votes.length} divisions, ${out.members.length} members, ${ballots} ballots → ${OUT} (${Math.round(fs.statSync(OUT).size / 1024)} KB) in ${Math.round((Date.now() - t0) / 1000)}s`);
})().catch((e) => { console.error('record fetch failed:', e.message); process.exit(1); });
