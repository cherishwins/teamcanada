import type { APIRoute } from 'astro';
import { DIVISIONS, HELD, QUESTIONS, officialPage } from '../../lib/alberta';

/**
 * Alberta's referendum of 19 October 2026 as data: all ten questions, all 87
 * electoral divisions. Elections Alberta publishes the same count as ten
 * spreadsheets; this is the one file. Pre-rendered, like the record: the count
 * is final, and a correction would arrive as a commit.
 */
export const prerender = true;

const count = ([first, second, ballots]: number[]) => ({ first, second, ballots });
export const GET: APIRoute = () =>
  new Response(JSON.stringify({
    event: 'Alberta provincial referendum',
    held: HELD,
    source: 'Elections Alberta, Official Results, https://officialresults.elections.ab.ca/',
    licence: 'CC0-1.0',
    note: 'For questions 1 to 9, first is Yes and second is No. For question 10, first is to remain a province of Canada and second is to commence the legal process to hold a binding referendum on separation. Ballots counts every ballot cast on the question, including blank, declined and rejected ones.',
    questions: QUESTIONS.map((q) => ({ n: q.n, text: q.text, ...count(q.total) })),
    divisions: DIVISIONS.map((d) => ({ n: d.n, name: d.name, electors: d.electors, official: officialPage(d), results: d.votes.map((v, i) => ({ question: i + 1, ...count(v) })) })),
  }, null, 1), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
