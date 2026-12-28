/**
 * The reads, described once.
 *
 * Every read's title, imprint, date and length used to be typed on its page,
 * again in /read, again in feed.xml.ts, and its length a fourth time as a sum
 * on the /read share card. The copies disagreed:
 *   - Three reads were dated 4, 12 and 20 May in their Article markup and the
 *     feed, and one of them says in its own text that its figures are
 *     "current to June 1, 2026". The legacy site dated all five 1 June 2026,
 *     and two of the original bylines read "June 2026". Nothing on the page
 *     showed a date, so nothing a reader saw could catch it.
 *   - The lengths were off by up to 6% from the articles they described
 *     (2,717 words claimed for a body of 2,637).
 * Now the page, /read, the feed, the Article markup, the OG article tags and
 * the share card all read this array, the date is printed on every read, and
 * tools/check-figures.cjs counts each built article and fails the build when
 * `words` is not its count, printing the number to write here.
 *
 * `published` is the first publication, backed by the read's own text where it
 * has one: The Closed Loop prints "RELEASED 31 May 2026"; The Vertical
 * Squeeze's source PDF is dated 20260529; the other three follow the legacy
 * site's 1 June, which is also when the recession piece's figures end. Change
 * one only with a better source than that.
 *
 * In the order /read lists them, which is the editor's; the feed sorts by date.
 */
export interface ReadMeta {
  slug: string;
  title: string;
  /** Caps label above the headline, and the Article's section. */
  imprint: string;
  /** One or two sentences for /read and the feed. */
  blurb: string;
  /** The feed's summary where it differs from the blurb. */
  feed?: string;
  /** First published, YYYY-MM-DD. */
  published: string;
  /** Counted from the built article by check-figures, never estimated. */
  words: number;
  /**
   * The last SUBSTANTIVE change, YYYY-MM-DD, where there has been one: a
   * fact or a sentence a reader would notice, not a typo or a restyle. It
   * becomes the Article's dateModified and the page's article:modified_time.
   * Leave it out until something changes; it is not a build stamp.
   */
  modified?: string;
  /**
   * THE PAPER REGISTER. A Northern Temper paper carries its number here and
   * nowhere else. The imprint is derived from it (see `paperImprint`), so the
   * label on the page, on /read, in the feed and on the share card cannot
   * disagree with the number. tools/check-figures.cjs proves the register:
   * numbers run 1..N with no gap and no repeat, each paper's imprint is the
   * derived one, and a later number is never dated before an earlier one.
   * The next paper takes `nextPaper()`; do not pick a number by hand, and
   * do not keep this list anywhere else (a session's memory is not a file).
   */
  paper?: number;
}

/** The imprint every paper prints, from its number. */
export const paperImprint = (n: number) => `Northern Temper · Paper No. ${String(n).padStart(2, '0')}`;

export const READS: ReadMeta[] = [
  {
    slug: 'an-honourable-house', title: 'An Honourable House', imprint: 'A speech, with receipts',
    blurb: 'The White House said it was ending Canada’s free ride. A three-minute speech that takes it at its word and reads the list aloud, with a source for every claim.',
    published: '2026-12-28', words: 942,
  },
  {
    slug: 'the-house-in-2026', title: 'The House in 2026, Counted', imprint: 'The record, counted',
    blurb: 'Every recorded division in the House of Commons this year, counted one way: who won, who voted with whom, and how rarely anyone broke ranks. No adjectives. Every number computed from the record.',
    published: '2026-12-22', words: 1594,
  },
  {
    slug: 'the-model-comes-home', title: 'The Model Comes Home', imprint: paperImprint(8), paper: 8,
    blurb: 'Canada built the model the world copies for owning roads, ports and power with retirement savings, and its funds own them abroad. The water under Canadian streets is wearing out. How the model comes home, with the deed kept public.',
    published: '2026-11-01', words: 4316,
  },
  {
    slug: 'the-last-switch', title: 'The Last Switch', imprint: paperImprint(7), paper: 7,
    blurb: 'Since 1950 nuclear weapons have crashed, burned, fallen and sunk, and none has gone off. Read how close each came. The record starts over Canada, and ends with three things Canada can do this year.',
    published: '2026-11-01', words: 5196,
  },
  {
    slug: 'the-notice-is-free', title: 'The Notice Is Free', imprint: paperImprint(6), paper: 6,
    blurb: 'A private company holds the documents for Canada’s public work, and a Canadian firm is charged to read them. The trade agreement makes the notice free and lets the file carry a price in two words. Three things a council could direct this month.',
    published: '2026-10-27', words: 2728,
  },
  {
    slug: 'the-protein-leaves-as-water', title: 'The Protein Leaves as Water', imprint: paperImprint(5), paper: 5,
    blurb: 'Canada ships its whey south as water, buys the powder back, and since September pays a surtax on the return. A plan to dry Canadian whey in Canada: one skid beside one vat, not a new factory, with every figure of the model computed on the page.',
    published: '2026-10-27', words: 4838,
  },
  {
    slug: 'under-the-shield', title: 'Under the Shield', imprint: paperImprint(4), paper: 4,
    blurb: 'Canada has already started building a home for its most sensitive data. A Canadian address is not a Canadian key: three locks, three tiers, one set of keys, and a hardened copy under the Shield.',
    // The owner's PDF said "No. 02"; the register had 02 and 03 taken.
    published: '2026-10-22', words: 3804,
  },
  {
    slug: 'common-barrel', title: 'Common Barrel', imprint: paperImprint(3), paper: 3,
    blurb: 'Canada ships its crude south to be refined, then buys fuel back. A proposal to own the refinery instead, together: by the producers who fill it, the pensions that fund it, First Nations partners, and any Canadian who wants a share.',
    // Published two days before the Alberta referendum of 19 October 2026 in
    // the present tense; flipped to the past tense on 22 October 2026.
    published: '2026-10-17', modified: '2026-10-22', words: 2694,
  },
  {
    slug: 'the-waiting-discount', title: 'The Waiting Discount', imprint: paperImprint(2), paper: 2,
    blurb: 'Sixty years of oil sands tailings, the regulator’s own numbers, and why the ponds are cheaper to keep than to clean. The one rule that would make somebody pay to finish.',
    published: '2026-10-14', modified: '2026-12-21', words: 4966,
  },
  {
    slug: 'the-warning-label', title: 'The Warning Label', imprint: paperImprint(1), paper: 1,
    blurb: 'Dominant powers keep putting warning labels on rising competitors, and the labels keep failing. What a British law from 1887 can tell Canada about the China panic.',
    published: '2026-10-06', words: 3876,
  },
  {
    slug: 'the-red-is-the-work', title: 'The Red Is the Work', imprint: 'A reading of the leaf',
    blurb: 'The red on a maple leaf is not the leaf dying. The tree makes it, on purpose, to cover the work of taking back what it needs before winter. A reading of the flag.',
    published: '2026-09-24', words: 1180,
  },
  {
    slug: 'the-closed-loop', title: 'The Closed Loop', imprint: 'NPSI · Working Paper No. 6',
    blurb: 'How Canadian energy, minerals and two-ocean geography become one forty-year trade with Korea. The anchor case for the middle-power argument.',
    feed: 'How Canadian energy, minerals and two-ocean geography become one forty-year trade with Korea. Korea holds the silicon; Canada holds the power.',
    published: '2026-05-31', words: 2648,
  },
  {
    slug: 'the-vertical-squeeze', title: 'The Vertical Squeeze', imprint: 'Fit For Gov · Dossier',
    blurb: 'The order of government closest to you has the most responsibility and the least revenue. The imbalance, costed.',
    published: '2026-05-29', words: 3722,
  },
  {
    slug: 'changed-my-mind', title: 'I Campaigned Against This Man', imprint: 'An honest account',
    blurb: 'A Conservative campaigner did the homework and changed his mind. Not a conversion — an argument for looking instead of yelling.',
    published: '2026-06-01', words: 1219,
  },
  {
    slug: 'two-leaders', title: 'The Wave Hit Every G7 Democracy. Two Leaders Beat It.', imprint: 'A governance reading',
    blurb: 'Anti-incumbent anger flattened the West. Two leaders are the exceptions, and the reason is a method, not a party.',
    published: '2026-06-01', words: 758,
  },
  {
    slug: 'honest-answer', title: 'One Question. Seven Leaders. An Honest Answer.', imprint: 'The record, set straight',
    blurb: 'The viral "who is in recession" quiz, answered with every official G7 GDP figure. The trick is in the question.',
    published: '2026-06-01', words: 710,
  },
];

/** The papers, in number order. */
export const papers = () => READS.filter((r) => r.paper).sort((a, b) => a.paper! - b.paper!);
/** The number the next paper takes. */
export const nextPaper = () => (papers().at(-1)?.paper ?? 0) + 1;

export function read(slug: string): ReadMeta {
  const r = READS.find((x) => x.slug === slug);
  if (!r) throw new Error(`src/lib/reads.ts has no read "${slug}"`);
  return r;
}

/** "1 June 2026", the form the site already prints dates in. */
export const longDate = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${iso}T12:00:00Z`));
