/**
 * Alberta's referendum of 19 October 2026, counted once.
 *
 * /record/alberta, /api/alberta.json, /sources, /record, /math and the share
 * card all read it from here. The snapshot is Elections Alberta's official
 * count by electoral division, written by tools/record/alberta.cjs; nothing
 * below is typed. The build stops if a column does not sum to its total or a
 * sentence the page is written around stops being true.
 *
 * Question 10 did not ask "stay or leave". Its second option was to start the
 * legal process toward a binding vote on separation. The page and every label
 * say "remain" and "start the process", which is what people marked.
 */
import data from '../data/record/alberta-2026.json';

/** First option, second option, every ballot cast (valid or not). */
type Count = [number, number, number];
export interface AbDivision { n: number; name: string; electors: number; votes: Count[] }
export interface AbQuestion { n: number; text: string; total: Count }

export const HELD = data.held;
export const QUESTIONS = data.questions as AbQuestion[];
export const DIVISIONS = data.divisions as AbDivision[];
export const Q10 = QUESTIONS[9];

const first = (c: Count) => c[0] / (c[0] + c[1]);
/** The share of valid votes to remain. */
export const remain = (d: AbDivision) => first(d.votes[9]);
export const turnout = (d: AbDivision) => d.votes[9][2] / d.electors;
/** The official poll-by-poll page for one division. */
export const officialPage = (d: AbDivision) =>
  `https://officialresults.elections.ab.ca/orPollResultsReferendum2026.cfm?EventID=202610&ED=${String(d.n).padStart(2, '0')}`;
/** Of the other nine questions, how many this division answered as the province did. */
export const withProvince = (d: AbDivision) =>
  QUESTIONS.slice(0, 9).filter((q, i) => first(d.votes[i]) > 0.5 === first(q.total) > 0.5).length;

const sum = (ds: AbDivision[], f: (d: AbDivision) => number) => ds.reduce((t, d) => t + f(d), 0);

function area(name: string, test: (d: AbDivision) => boolean) {
  const divisions = DIVISIONS.filter(test).sort((a, b) => remain(b) - remain(a));
  const a = sum(divisions, (d) => d.votes[9][0]);
  const valid = a + sum(divisions, (d) => d.votes[9][1]);
  return { name, divisions, valid, share: a / valid, stayed: divisions.filter((d) => remain(d) > 0.5).length };
}
const city = (c: string) => (d: AbDivision) => d.name.startsWith(`${c}-`);
export const AREAS = [
  area('Edmonton', city('Edmonton')),
  area('Calgary', city('Calgary')),
  area('Everywhere else', (d) => !city('Edmonton')(d) && !city('Calgary')(d)),
];

const electors = sum(DIVISIONS, (d) => d.electors);
const [stay, start, cast] = Q10.total;
export const SUMMARY = {
  stay, start, cast, electors,
  valid: stay + start,
  share: first(Q10.total),
  turnout: cast / electors,
  /** Blank, declined and rejected ballots on Question 10. */
  spoiled: cast - stay - start,
  divisions: DIVISIONS.length,
  stayed: DIVISIONS.filter((d) => remain(d) > 0.5).length,
  /** The divisions where the second option led, closest first. */
  other: DIVISIONS.filter((d) => remain(d) < 0.5).sort((a, b) => remain(b) - remain(a)),
  highest: [...DIVISIONS].sort((a, b) => remain(b) - remain(a))[0],
};

for (const [i, q] of QUESTIONS.entries()) {
  for (const k of [0, 1, 2] as const) {
    const s = sum(DIVISIONS, (d) => d.votes[i][k]);
    if (s !== q.total[k]) throw new Error(`alberta: question ${q.n}, column ${k}: divisions sum to ${s}, the total is ${q.total[k]}`);
  }
}
// What the page says in words rather than in figures.
const yes = QUESTIONS.slice(0, 9).map((q) => first(q.total) > 0.5);
if (!yes.slice(0, 5).every(Boolean) || yes.slice(5).some(Boolean) || SUMMARY.other.length !== 2 || AREAS[2].stayed + SUMMARY.other.length !== AREAS[2].divisions.length) {
  throw new Error('alberta: the count no longer says what /record/alberta says about it in words; re-read the page');
}
