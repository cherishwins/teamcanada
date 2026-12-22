/**
 * Alberta's referendum of 19 October 2026, from Elections Alberta's own sheets.
 *
 *   node tools/record/alberta.cjs      writes src/data/record/alberta-2026.json
 *
 * Elections Alberta publishes one spreadsheet for each of the ten questions,
 * one row for each of the 87 electoral divisions. They are the official count,
 * so this is run by hand if a correction is ever published, not on a schedule.
 *
 * Nothing is written unless it adds up: 87 divisions on every sheet, every
 * column equal to the total printed under it, the same electors on all ten,
 * and a whole number of ballots behind every turnout. (The sheets print a
 * turnout to ten decimals and no ballot count; electors times turnout gives
 * the count back exactly, and what is over the valid votes was blank,
 * declined or rejected.)
 *
 * An .xlsx is a zip of XML. Node inflates it with zlib, so this needs no
 * library, like the record's fetcher.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT = path.join(__dirname, '..', '..', 'src', 'data', 'record', 'alberta-2026.json');
const url = (q) => `https://officialresults.elections.ab.ca/orEDResultsReferendum2026.cfm?EventId=2026${String(q).padStart(2, '0')}&MODE=exED`;

/** The files in a zip, by name, read from its central directory. */
function unzip(buf) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a zip: Elections Alberta sent something that is not a spreadsheet');
  const files = {};
  for (let i = 0, p = buf.readUInt32LE(end + 16); i < buf.readUInt16LE(end + 10); i++) {
    const [method, size, n, x, c, at] = [buf.readUInt16LE(p + 10), buf.readUInt32LE(p + 20), buf.readUInt16LE(p + 28), buf.readUInt16LE(p + 30), buf.readUInt16LE(p + 32), buf.readUInt32LE(p + 42)];
    const from = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28);
    const raw = buf.subarray(from, from + size);
    files[buf.toString('utf8', p + 46, p + 46 + n)] = () => (method ? zlib.inflateRawSync(raw) : raw).toString('utf8');
    p += 46 + n + x + c;
  }
  return files;
}

const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s) => s.replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&(\w+);/g, (m, e) => ENTITY[e] ?? m);

function sheet(buf) {
  const z = unzip(buf);
  const strings = [...z['xl/sharedStrings.xml']().matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => plain([...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join('')));
  const name = Object.keys(z).find((f) => f.startsWith('xl/worksheets/sheet'));
  return [...z[name]().matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((r) =>
    [...r[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(([, a, b]) => {
      const v = /<v>([^<]*)<\/v>/.exec(b ?? '');
      return !v ? '' : a.includes('t="s"') ? strings[+v[1]] : v[1];
    }));
}

/** The sheets shout. CALGARY-BHULLAR-MCCALL is Calgary-Bhullar-McCall. */
const said = (s) => s.toLowerCase()
  .replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
  .replace(/\bMc(\p{L})/gu, (_, b) => `Mc${b.toUpperCase()}`);

(async () => {
  const problems = [];
  const questions = [];
  let divisions;
  for (let q = 1; q <= 10; q++) {
    const res = await fetch(url(q), { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; public-record reader)' } });
    if (!res.ok) throw new Error(`question ${q}: ${res.status}`);
    const rows = sheet(Buffer.from(await res.arrayBuffer()));
    const text = rows.find((r) => /^Question \d+:/.test(r[0]))[0];
    if (!text.startsWith(`Question ${q}:`)) problems.push(`asked for question ${q}, got "${text.slice(0, 14)}"`);
    const body = rows.filter((r) => /^\d\d$/.test(r[0]));
    const [, , electors, a, b] = rows.find((r) => r[0] === 'Total Valid Vote').map(Number);
    if (body.length !== 87) problems.push(`question ${q}: ${body.length} divisions`);
    divisions ??= body.map((r) => ({ n: +r[0], name: said(r[1]), electors: +r[3], votes: [] }));
    body.forEach((r, i) => {
      const ballots = (+r[3] * +r[6]) / 100;
      if (Math.abs(ballots - Math.round(ballots)) > 1e-4) problems.push(`question ${q}, ${r[1]}: ${ballots} ballots`);
      if (+r[3] !== divisions[i].electors || +r[0] !== divisions[i].n) problems.push(`question ${q}, ${r[1]}: not the division or the electors the first sheet had`);
      divisions[i].votes.push([+r[4], +r[5], Math.round(ballots)]);
    });
    const sum = (k) => divisions.reduce((t, d) => t + d.votes[q - 1][k], 0);
    if (sum(0) !== a || sum(1) !== b) problems.push(`question ${q}: the divisions sum to ${sum(0)} and ${sum(1)}, the sheet says ${a} and ${b}`);
    if (divisions.reduce((t, d) => t + d.electors, 0) !== electors) problems.push(`question ${q}: electors do not sum to ${electors}`);
    questions.push({ n: q, text: text.replace(/^Question \d+:\s*/, ''), total: [a, b, sum(2)] });
  }
  if (problems.length) {
    console.error(`alberta: nothing written, ${problems.length} problem(s)\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  const head = JSON.stringify({ event: 'Alberta provincial referendum', held: '2026-10-19', source: 'Elections Alberta, Official Results', read: new Date().toISOString().slice(0, 10) }).slice(1, -1);
  // One division to a line: a correction then shows up in a diff as itself.
  fs.writeFileSync(OUT, `{${head},\n"questions":[\n${questions.map((q) => JSON.stringify(q)).join(',\n')}\n],\n"divisions":[\n${divisions.map((d) => JSON.stringify(d)).join(',\n')}\n]}\n`);
  console.log(`alberta: 10 questions, ${divisions.length} divisions, every column equal to its printed total`);
})();
