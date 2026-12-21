/**
 * Every hand-entered figure on this site, written once.
 *
 * `src/lib/sources.ts` covers the LIVE figures — fetched, with a fallback and a
 * date. This file covers the other kind: numbers that come out of a document
 * rather than an endpoint, and therefore have to be typed by a person. The site
 * has a long record of what happens to typed numbers. The water ratio was typed
 * and went wrong for years. `llms.txt` restated a live figure and drifted from
 * it in a day. `CLAUDE.md` has described something untrue four times. Every one
 * of those was a value written down in more than one place, or written down and
 * never looked at again.
 *
 * So the rule is the same as everywhere else here: write it once, render it
 * from the one copy, and make the build say something when it goes stale.
 *
 * WHAT THIS FIXES, CONCRETELY. The federal accumulated deficit was typed in
 * three places — a number in the calculator's constants, the string `$1,266B`
 * in /math, and the string `$1,266B` again in /sources. The calculator
 * interpolated its raw constant and rendered **`$1266B`** while the other two
 * rendered **`$1,266B`**: the same figure, printed two different ways, on a
 * site whose whole argument is that its figures are checkable. Nobody typed
 * that inconsistency on purpose. It is just what three copies do.
 *
 * ADDING A FIGURE. Put it here, give it a `display` that is exactly how it
 * should print, and cite it. If the source republishes on a cycle, set
 * `reviewBy` — `tools/check-figures.cjs` fails the build the day it passes,
 * which is the only part of this that cannot be forgotten.
 */

export interface StaticFigure {
  /** The machine value, for arithmetic. Unformatted. */
  readonly value: number;
  /** Exactly how this figure prints, everywhere it appears. */
  readonly display: string;
  /** Who published it. Matches the `source` column on /sources. */
  readonly source: string;
  /** The period it describes, or '—' where the figure has no vintage. */
  readonly period: string;
  /**
   * ISO date after which this figure must be re-checked against its source,
   * for figures whose publisher runs on a cycle. The build FAILS once it
   * passes — see tools/check-figures.cjs. Omit for figures that do not have
   * a next edition: the number of lakes over 100 km² is not waiting on a
   * release, and a review date on it would be noise that teaches people to
   * ignore the real ones.
   */
  readonly reviewBy?: string;
  /** Why it expires, and what to replace it with. Read by whoever it wakes. */
  readonly reviewNote?: string;
}

/**
 * The federal accumulated deficit, and the reason this file exists.
 *
 * Verified against the primary source rather than carried forward: the Annual
 * Financial Report for 2025-26 (Department of Finance, published 6 November
 * 2026) states "the federal debt stood at $1,306.1 billion at March 31, 2026,
 * up $39.6 billion from March 31, 2025" (the year's $39.3 billion deficit and
 * $0.3 billion of remeasurement losses). The site rounds to $1,306B and says
 * March 2026. The prior year was not restated: it is still $1,266.5 billion,
 * which is what the site printed until 21 December 2026.
 * https://www.canada.ca/en/department-finance/services/publications/annual-financial-report/2026.html
 *
 * DO NOT swap this for StatCan table 10-10-0002. That series is "central
 * government debt", which is a DIFFERENT definition, and substituting it would
 * repeat precisely the error that retired "eleven times" — two numbers that
 * look comparable, computed on different bases. The replacement is the next
 * Public Accounts, or nothing.
 *
 * It is not live because there is no key-free endpoint for it. Public Accounts
 * is tabled as a document. That is exactly why it needs `reviewBy`.
 */
export const FEDERAL_DEBT: StaticFigure = {
  value: 1306,
  display: '$1,306B',
  source: 'Public Accounts of Canada',
  period: 'March 2026',
  // The AFR for FY2025-26 was published 6 November 2026, ahead of Public
  // Accounts 2026. The next edition covers FY2026-27 on the same autumn cycle. The Fiscal
  // Monitor's running year-end number is NOT a substitute — Finance states it
  // is before end-of-year adjustments and is superseded by Public Accounts.
  reviewBy: '2027-12-15',
  reviewNote:
    'The Annual Financial Report for FY2026-27 should be out by now (the 2025-26 edition was published 6 November 2026). Take the accumulated deficit at 31 March 2027 from the Annual Financial Report, update value/display/period here, and move reviewBy on a year. Do not use the Fiscal Monitor year-end figure: Finance labels it pre-adjustment.',
};

/**
 * Trade-friction cost of separation. Trevor Tombe, University of Calgary: a 5%
 * rise in friction with the rest of Canada costs about 4% of GDP, 8% friction
 * about 6%. A published elasticity, not a release — no next edition, so no
 * review date.
 */
export const FRICTION_LOW = 0.04;
export const FRICTION_HIGH = 0.06;

/**
 * Cost of standing up a state, taken from the separation campaign's own
 * costing so the argument runs on their numbers rather than ours. Scaled per
 * person for other provinces, which is generous to their case: smaller states
 * do not get proportionally cheaper departments. The per-person base is
 * Alberta's population in the calculator's own dataset (see calculator.astro),
 * so Alberta reproduces $98-107B exactly; it is not a figure typed here.
 */
export const BUILD_STATE_LOW_B = 98;
export const BUILD_STATE_HIGH_B = 107;

/** NATO's Hague pledge, 2025: 5% of GDP by 2035. */
export const NATO_PCT = 0.05;
/** The direct-military part of that pledge; the other 1.5% is defence-related. */
export const NATO_DIRECT_PCT = 0.035;

/**
 * Nitrogen a plant recovers from a leaf before dropping it.
 *
 * Vergütz, Manzoni, Porporato, Novais & Jackson, "Global resorption
 * efficiencies and concentrations of carbon and nutrients in leaves of
 * terrestrial plants", Ecological Monographs 82(2): 205–220, 2012,
 * doi:10.1890/11-0416.1. From the abstract: a meta-analysis of 86 studies and
 * about 1,000 data points across six plant types found N resorption "differed
 * significantly from the commonly used global value of 50% (62.1%)".
 *
 * A GLOBAL mean across ferns, forbs, grasses, conifers and both kinds of woody
 * angiosperm — not a maple figure. /read/the-red-is-the-work says "a plant",
 * not "a maple", for that reason; do not tighten the prose to maples without
 * a maple source. A published finding, not a release: no next edition, so no
 * review date.
 */
export const N_RESORPTION: StaticFigure = {
  value: 62.1,
  display: '62%',
  source: 'Vergütz et al., Ecological Monographs',
  period: '2012 paper',
};

/**
 * Bill C-5's retained GDP, per Canadian, per year. From the 2022
 * Macdonald-Laurier Institute paper by Manucha and Tombe on full mutual
 * recognition between provinces. A published estimate, not a release: no next
 * edition, so no review date.
 *
 * /math and /build print it, and so do their share cards. Most copies were
 * typed as `$5,100`, and the one Act III's playbook section builds to had been
 * lost in migration: its label printed with no number above it. Every copy
 * now renders `display` from here. /sources shows it with its unit, "per
 * Canadian", composed below rather than typed a second time.
 */
export const C5_RETAINED_GDP: StaticFigure = {
  value: 5100,
  display: '$5,100',
  source: 'Macdonald-Laurier Institute',
  period: '2022 paper',
};

/**
 * The oil sands tailings figures Paper No. 02 (/read/the-waiting-discount)
 * runs on. Four numbers from two annual publishers, neither with an endpoint.
 *
 * FLUID_TAILINGS is the regional inventory of fluid tailings, new and legacy,
 * from the Alberta Energy Regulator's "State of Fluid Tailings Management for
 * Mineable Oil Sands, 2025" (dated 30 October 2026), section 7, page 9:
 * "Total fluid tailings volumes increased from 1075 million cubic metres
 * (Mm³) in 2014 to 1588 Mm³ in 2025." The same page gives the year's net
 * addition (83.9 Mm³, from 41.9 in 2024), which the paper prints, footnoted.
 * The paper first ran on the 2024 edition (1505 Mm³). The report's text and
 * its own Appendix 3 disagree: the appendix's industry total is 1589.9 for
 * 2025 and 1559.7 for 2024, almost all of the 2024 gap at Mildred Lake (54.3
 * Mm³), and both editions carry it. Cite the text, as the report states it.
 * Its ponded-water figure for 2025 is given three ways (364.8 in section 7.2,
 * 380.7 elsewhere in the text, 375.7 in Appendix 5), so the paper keeps the
 * 2024 edition's 380.7 with its year and says so.
 *
 * TAILINGS_SECURITY and TAILINGS_LIABILITY are the Mine Financial Security
 * Program's pair as the AER publishes it, "MFSP liability and security",
 * reported by 30 June 2026 and dated 29 September 2026: $4.70 billion held
 * against $55.7 billion of operator-estimated closure liability, OIL SANDS
 * AND COAL MINES TOGETHER. Until December 2026 this file carried the oil
 * sands mines alone, $1.8 billion against $51.9 billion (September 2025),
 * because the Auditor General of Alberta's December 2025 audit published the
 * split. It said in the same footnote that the split "is currently not
 * publicly available", and nobody has published it for 2026. The oil sands
 * security alone is published (TAILINGS_SECURITY_OIL_SANDS); the oil sands
 * liability alone is not. Dividing one by the coal-inclusive liability, or by
 * last year's $51.9 billion, would be the two-vintages error that retired
 * "eleven times". So the ratio runs on the AER's own like-for-like pair, and
 * every page that prints it says the coal mines are in it (about 1.5% of the
 * liability in 2025, the last year anyone split it).
 *
 * Both publishers run on a yearly cycle (the AER's tailings report each
 * autumn, the MFSP figures each September), which is exactly the case
 * `reviewBy` exists for.
 */
export const FLUID_TAILINGS: StaticFigure = {
  value: 1588,
  display: '1,588 million m³',
  source: 'Alberta Energy Regulator',
  period: '2025',
  reviewBy: '2027-12-15',
  reviewNote:
    'The AER\'s State of Fluid Tailings Management report for 2026 should be out by now (the 2025 edition was dated 30 October 2026, at aer.ca under tailings management reports). Take the regional total from section 7 TEXT, not Appendix 3, update value/display/period, re-read the paper\'s figures that come from the same page (the year\'s net addition, Figure 1, the "every year but one" line) and the water sentence, and move reviewBy on a year.',
};

export const TAILINGS_SECURITY: StaticFigure = {
  value: 4.7,
  display: '$4.7B',
  source: 'Alberta Energy Regulator, MFSP',
  period: 'September 2026',
  reviewBy: '2027-11-15',
  reviewNote:
    'The MFSP "Security and Liability" sheet and the "Annual MFSP Submissions" for the 2026 reporting year should be posted by now (the 2026 ones were dated 29 September 2026, static.aer.ca/prd/documents/liability/). Update TAILINGS_SECURITY and TAILINGS_LIABILITY together from the same sheet (oil sands and coal), TAILINGS_SECURITY_OIL_SANDS from the submissions, and move all three reviewBy dates on a year. If anyone has published the oil sands liability alone for the same year, switch the pair to oil sands only and say so on the paper.',
};

export const TAILINGS_LIABILITY: StaticFigure = {
  value: 55.7,
  display: '$55.7B',
  source: 'Alberta Energy Regulator, MFSP',
  period: 'September 2026',
  reviewBy: '2027-11-15',
  reviewNote:
    'Update with TAILINGS_SECURITY, from the same MFSP sheet, oil sands and coal together.',
};

/**
 * The oil sands mines' own security, "As of September 29, 2026 … amounted to
 * $3 881 871 326 compared with $1 781 479 351 for September 2025" (AER,
 * Annual MFSP Submissions, 2026). Syncrude's second operating-life deposit
 * ($1.58 billion) and Fort Hills' first deposits ($517 million) are most of
 * the rise. Printed beside the pair, never divided by it.
 */
export const TAILINGS_SECURITY_OIL_SANDS: StaticFigure = {
  value: 3.88,
  display: '$3.9B',
  source: 'Alberta Energy Regulator, MFSP',
  period: 'September 2026',
  reviewBy: '2027-11-15',
  reviewNote: 'Update with TAILINGS_SECURITY, from the Annual MFSP Submissions, oil sands mines section.',
};

/** The share of the mine closure liability that is secured. Computed, never typed. */
export const TAILINGS_SECURED_PCT = (TAILINGS_SECURITY.value / TAILINGS_LIABILITY.value) * 100;

/**
 * The whey figures Paper No. 05 (/read/the-protein-leaves-as-water) runs on.
 * Four published numbers from four documents, none with an endpoint.
 *
 * WHEY_US_SHARE is the Financial Post's figure (Andrew Rankin, 21 September
 * 2026): about 90 per cent of Canada's high-protein whey imports come from
 * the United States. A reported share with no next edition; no review date.
 *
 * WHEY_SURTAX is the rate the Canada Border Services Agency gives in Customs
 * Notice 26-23 for the United States Surtax Order (2026): 50 per cent on
 * whey under HS 0404, in force 8 September 2026. It is not on a publishing
 * cycle. It is a measure in a live trade dispute that can be lifted or
 * changed by order on any day, which is the other way a typed figure goes
 * stale, so it carries a review date anyway: the paper's whole premise is
 * that the return trip is taxed.
 *
 * WPC_AUG_2026 and WPC_AUG_2023 are Vesper's average United States price of
 * whey protein concentrate, a tonne, as the owner's PDF cites the Financial
 * Post citing them. Two dated readings of a series; the paper prints their
 * ratio, computed. The series moves monthly, but a dated reading does not:
 * no review date. NOT VERIFIED from the sandbox on 27 October 2026: the
 * Post refuses fetches and no other outlet repeats the pair. The page says
 * so beside them and prints the verified neighbours (USDA via CNN: US$13 a
 * pound in June 2026, US$10 to $11 by late September; NutraIngredients
 * citing Vesper: US$32,000 a tonne in June 2026 against US$5,500 in 2023).
 * If the owner can open the Post's page, confirm the two figures there and
 * delete this note and the page's flag.
 *
 * SMPIF_CAP and SMPIF_BUDGET are the Supply Management Processing Investment
 * Fund's maximum per project and total budget, from Agriculture and Agri-Food
 * Canada's program page. The program runs to 31 March 2028 and the dairy
 * intake can close before that, so both carry the same review date and the
 * same note: the paper says the door is open, and the build should fail the
 * first time nobody has checked that in six months.
 */
export const WHEY_US_SHARE: StaticFigure = {
  value: 90,
  display: 'about 90%',
  source: 'Financial Post',
  period: '2026',
};

export const WHEY_SURTAX: StaticFigure = {
  value: 50,
  display: '50%',
  source: 'Canada Border Services Agency, Customs Notice 26-23',
  period: 'from 8 September 2026',
  reviewBy: '2027-04-27',
  reviewNote:
    'Check whether the United States Surtax Order (2026) still applies a 50% surtax to whey under HS 0404 (CBSA Customs Notice 26-23 and any later notice amending or repealing it). If the rate changed or the order was lifted, update value/display/period, re-read /read/the-protein-leaves-as-water (its premise is the taxed return trip; its landed-price figure multiplies by this rate) and its share card, and move reviewBy on six months.',
};

export const WPC_AUG_2026: StaticFigure = {
  value: 28160,
  display: 'US$28,160',
  source: 'Vesper, via the Financial Post',
  period: 'August 2026',
};

export const WPC_AUG_2023: StaticFigure = {
  value: 5620,
  display: 'US$5,620',
  source: 'Vesper, via the Financial Post',
  period: 'August 2023',
};

/** How many times the August 2026 price is the August 2023 one. Computed, never typed. */
export const WPC_RATIO = WPC_AUG_2026.value / WPC_AUG_2023.value;

export const SMPIF_CAP: StaticFigure = {
  value: 10,
  display: '$10M',
  source: 'Agriculture and Agri-Food Canada, SMPIF',
  period: 'to 31 March 2028',
  reviewBy: '2027-04-27',
  reviewNote:
    'Confirm on agriculture.canada.ca that the Supply Management Processing Investment Fund dairy intake is still open, the maximum is still $10 million a project and the budget $397.5 million to 31 March 2028. /read/the-protein-leaves-as-water says the door is open and names the Stage 1 address; if the intake has closed, say so on the page and in its "The money" table, then move reviewBy on six months.',
};

export const SMPIF_BUDGET: StaticFigure = {
  value: 397.5,
  display: '$397.5M',
  source: 'Agriculture and Agri-Food Canada, SMPIF',
  period: 'to 31 March 2028',
  reviewBy: '2027-04-27',
  reviewNote: 'Update with SMPIF_CAP, from the same program page.',
};

/**
 * The procurement figures Paper No. 06 (/read/the-notice-is-free) runs on.
 *
 * MERX_PROVINCE and MERX_NATIONAL are MERX's published supplier prices
 * (merx.com/public/pricing, re-read 27 October 2026): the "Local" plan is
 * $50 a month billed annually, the "National" plan $167 a month billed
 * annually, so a year is $600 and $2,004. The page prints monthly rates;
 * the yearly totals are the twelve-month products and the paper prints them
 * as such. The PDF also priced "a single solicitation" at about $70. MERX
 * publishes no such price: its FAQ says a Basic subscriber "may ... pay a
 * one-time access fee" and that pay-as-you-go "is no longer generally
 * available"; the $70 appears only on third-party sites. So there is no
 * MERX_DOCUMENT figure, and the page says the fee is unpublished. A vendor's
 * price list changes without notice, and the paper's whole point is what the
 * toll costs, so both carry a review date. MERX_SALE is what Mediagrif paid
 * BMO for the business on 11 December 2002, as Lexpert reported it:
 * history, no review.
 */
export const MERX_PROVINCE: StaticFigure = {
  value: 600,
  display: '$600',
  source: 'MERX, published supplier plans',
  period: 'checked 27 October 2026',
  reviewBy: '2027-04-27',
  reviewNote:
    'Re-read MERX\'s supplier plans at merx.com/public/pricing: the Local plan (one province) and the National plan, billed annually, times twelve. Update MERX_PROVINCE and MERX_NATIONAL together with the date checked, re-read /read/the-notice-is-free (its three facts, its doors table and its share card print them), and move reviewBy on six months.',
};

export const MERX_NATIONAL: StaticFigure = {
  value: 2004,
  display: '$2,004',
  source: 'MERX, published supplier plans',
  period: 'checked 27 October 2026',
  reviewBy: '2027-04-27',
  reviewNote: 'Update with MERX_PROVINCE, from the same price list.',
};

export const MERX_SALE: StaticFigure = {
  value: 6.5,
  display: '$6.5M',
  source: 'Lexpert',
  period: '11 December 2002',
};

/**
 * The figures /sources lists as fixed, in the order the page shows them.
 *
 * /sources used to retype each of these. It now renders this array, so a figure
 * cannot appear on the receipts page saying one thing and on an act saying
 * another — the failure mode the whole page exists to prevent.
 */
export const FIXED_FIGURES: readonly (StaticFigure & { figure: string; note?: string })[] = [
  { figure: 'Lakes larger than 100 km²', value: 563, display: '563',
    source: 'Statistics Canada', period: '—',
    note: 'Volume-based. No denominator, so no vintage problem.' },
  { figure: 'Share of the world’s wetlands', value: 25, display: '~25%',
    source: 'Statistics Canada', period: '—' },
  { figure: 'Great Lakes share of global fresh surface water', value: 18, display: '~18%',
    source: 'Statistics Canada', period: '—' },
  { figure: 'Canada–US border that is water', value: 40, display: '~40%',
    source: 'Statistics Canada', period: '—' },
  { figure: 'Passengers diverted, 11 September 2001', value: 33000, display: '33,000+',
    source: 'Transport Canada', period: '2001' },
  { figure: 'Aircraft and people received at Gander', value: 6595, display: '38 · 6,595',
    source: 'Transport Canada', period: '2001' },
  { figure: 'Canadian deaths, Afghanistan', value: 158, display: '158',
    source: 'Canadian Armed Forces', period: '2001–2014' },
  { figure: 'Federal accumulated deficit', ...FEDERAL_DEBT },
  { figure: 'Trade-friction cost of separation', value: 4, display: '4–6% of GDP',
    source: 'Tombe, University of Calgary', period: '—',
    note: '4% at a 5% rise in friction; 6% at 8%. Feeds the calculator.' },
  { figure: 'Cost of standing up a state', value: BUILD_STATE_LOW_B, display: '$98–107B',
    source: 'Alberta Prosperity Project', period: '—',
    note: 'The separation campaign’s own costing, used as published and scaled per person for other provinces.' },
  { figure: 'Defence floor', value: 5, display: '5% of GDP',
    source: 'NATO, Hague summit', period: '2025' },
  { figure: 'Bill C-5 retained GDP', ...C5_RETAINED_GDP,
    display: `${C5_RETAINED_GDP.display} per Canadian` },
  { figure: 'Oil sands fluid tailings, new and legacy', ...FLUID_TAILINGS,
    note: 'The regional inventory across every mine. The paper on it prints the year’s addition and the ponded water from the same report.' },
  { figure: 'Mine closure security held, oil sands and coal mines', ...TAILINGS_SECURITY,
    note: 'The pair as the regulator publishes it. The coal mines were about 1.5% of the liability in 2025, the last year anyone split it.' },
  { figure: 'Mine closure liability, operator-estimated, oil sands and coal mines', ...TAILINGS_LIABILITY,
    note: 'The security above covers about ' + TAILINGS_SECURED_PCT.toFixed(1) + '% of it. The oil sands share of the liability has not been published for 2026.' },
  { figure: 'Mine closure security held, oil sands mines alone', ...TAILINGS_SECURITY_OIL_SANDS,
    note: 'Up from $1.8B a year earlier. Never divided by the liability above, which includes coal.' },
  { figure: 'Leaf nitrogen a plant takes back before the leaf falls', ...N_RESORPTION,
    note: 'Global mean across six plant types, 86 studies, about 1,000 data points. Not a maple-specific figure, and the read that cites it says “a plant”, not “a maple”.' },

  { figure: 'High-protein whey imports that come from the United States', ...WHEY_US_SHARE,
    note: 'Of roughly 1,000 tonnes a month, as the Post reported it. The paper on it says what is modelled and what is published.' },
  { figure: 'Surtax on United States whey, HS 0404', ...WHEY_SURTAX,
    note: 'A measure in a live dispute, not a release; it carries a review date because it can be lifted on any day.' },
  { figure: 'Average US whey protein concentrate price, a tonne', ...WPC_AUG_2026,
    note: 'Against ' + WPC_AUG_2023.display + ' in ' + WPC_AUG_2023.period + ': ' + WPC_RATIO.toFixed(1) + ' times, computed from the two readings. As the paper\'s author cites the Financial Post; the Post\'s page could not be opened to confirm the pair, and the paper says so.' },
  { figure: 'Supply Management Processing Investment Fund, a project', ...SMPIF_CAP,
    note: 'Non-repayable, for licensed dairy processors; program budget ' + SMPIF_BUDGET.display + '. An application is not an approval.' },
  { figure: 'MERX national supplier plan, a year', ...MERX_NATIONAL,
    note: 'The National plan at $167 a month, billed annually; one province (the Local plan) is ' + MERX_PROVINCE.display + ' the same way. The tender notice itself is free by Article 506.5 of the Canadian Free Trade Agreement.' },
  { figure: 'What MERX sold for, 2002', ...MERX_SALE,
    note: 'Plus royalties. Mediagrif bought it from BMO Financial Group; the company is SOVRA today.' },
];
