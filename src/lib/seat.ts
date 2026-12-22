/**
 * The paper a reader votes on at /record/seat, set by a rule.
 *
 * The record includes every division because choosing "key votes" is where an
 * opinion would enter. A reader cannot be asked 250 questions, so something
 * has to choose, and it is these three tests rather than a person:
 *
 *   1. It was a vote on a whole bill in principle: second reading.
 *   2. At least two parties' benches stood on opposite sides. A unanimous
 *      vote cannot say where anybody sits.
 *   3. The bill's own Summary is short enough to read before voting
 *      (maxWords, in the bills file).
 *
 * Every second-reading vote that fails a test is listed on the page with the
 * test it failed. The words of each question are Parliament's (see
 * tools/record/bills.cjs); nothing on the paper is written here.
 *
 * Server only: it imports the snapshot. The browser gets chamber.ts.
 */
import file from '../data/record/bills-45-1.json';
import { compute, partyThatDay, PARTY_NAMES, type Division, type TheRecord } from './record';
import { IND, stood, type Bench } from './chamber';

interface Block { l?: string; t: string }
export interface Bill { title: string; short: string | null; sponsor: string | null; text: string; words: number; summary?: Block[] }
export interface Question {
  n: number; bill: string; date: string; title: string; short: string | null; summary: Block[]; text: string;
  sponsor: { name: string; party: string | null } | null;
  yea: number; nay: number; result: string; official: string; benches: Bench[];
}
export interface LeftOut { n: number; bill: string; title: string; why: string }

const BILLS = file as { session: string; maxWords: number; bills: Record<string, Bill> };
export const MAX_WORDS = BILLS.maxWords;

/** The label a party's bench carries in the drawing. */
export const abbr = (party: string | null) => (party ? PARTY_NAMES[party]?.abbr ?? party : IND);

export function paper(r: TheRecord = compute()) {
  if (BILLS.session !== r.session) throw new Error(`seat: the bills are for ${BILLS.session} and the record is ${r.session}; run tools/record/bills.cjs`);
  const byId = new Map(r.members.map((m) => [m.id, m]));
  const order = [...r.parties, ...new Set(r.members.map((m) => m.party ?? 'Independent').filter((p) => !r.parties.includes(p)))];
  const second = r.divisions.filter((d) => d.bill && /^2nd reading of Bill /.test(d.desc) && !/amendment\)/.test(d.desc));

  const questions: Question[] = [], leftOut: LeftOut[] = [];
  for (const d of second) {
    const bill = BILLS.bills[d.bill!];
    const title = d.desc.replace(/^2nd reading of Bill [CS]-\d+, /, '');
    const drop = (why: string) => leftOut.push({ n: d.n, bill: d.bill!, title, why });
    if (new Set(Object.values(d.positions).map((p) => p.pos)).size < 2) { drop('Every party’s bench voted the same way'); continue; }
    if (!bill) { drop('Its text has not been read yet'); continue; }
    if (!bill.summary) { drop(bill.words ? `Its summary runs to ${bill.words.toLocaleString('en-CA')} words` : 'It is printed without a summary'); continue; }
    const sponsor = bill.sponsor ? byId.get(bill.sponsor) : null;
    questions.push({
      n: d.n, bill: d.bill!, date: d.date, title: bill.title, short: bill.short, summary: bill.summary, text: bill.text,
      sponsor: sponsor ? { name: sponsor.name, party: sponsor.party } : null,
      yea: d.yea, nay: d.nay, result: d.result, official: d.official, benches: benchesOf(d, r, order),
    });
  }
  return { second, questions, leftOut, benches: seatedToday(r, order) };
}

/** Each party's ballots on a division, by the party every member sat for that day. */
export function benchesOf(d: Division, r: TheRecord, order: string[] = r.parties): Bench[] {
  const tally = new Map<string, Bench>();
  r.members.forEach((_, i) => {
    const c = d.ballots[i] ?? '-';
    if (c === '-') return;
    const p = partyThatDay(i, d.date) ?? 'Independent';
    if (!tally.has(p)) tally.set(p, { p: abbr(p === 'Independent' ? null : p), y: 0, n: 0, a: 0 });
    tally.get(p)![c === 'Y' ? 'y' : c === 'N' ? 'n' : 'a']++;
  });
  const out = [...order, ...[...tally.keys()].filter((p) => !order.includes(p))].flatMap((p) => tally.get(p) ?? []);
  // The drawing and the ledger must tell one story, or the build stops here.
  const y = out.reduce((t, b) => t + b.y, 0), n = out.reduce((t, b) => t + b.n, 0);
  if (y !== d.yea || n !== d.nay) throw new Error(`seat: division ${d.n} draws ${y}–${n} but the House recorded ${d.yea}–${d.nay}`);
  for (const [p, pos] of Object.entries(d.positions)) {
    const b = tally.get(p);
    if (!b || stood(b) !== pos.pos) throw new Error(`seat: ${p} on division ${d.n} disagrees with the record`);
  }
  return out;
}

/** The House as it sits now, for the opening picture and the last one. */
function seatedToday(r: TheRecord, order: string[]): Bench[] {
  return order.map((p) => ({ p: abbr(p === 'Independent' ? null : p), y: 0, n: 0, a: r.members.filter((m) => !m.left && (m.party ?? 'Independent') === p).length })).filter((b) => b.a);
}
