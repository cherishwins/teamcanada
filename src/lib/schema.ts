import { SITE, abs } from '../config.mjs';
import { upstream } from './upstream';
import { SESSION } from './record';
import OG_MANIFEST from './og-manifest.json';

/**
 * Structured data.
 *
 * Two things worth having beyond the site-level graph:
 *
 *  1. Article on each long-form piece, so a search engine understands them as
 *     articles with an author and a date rather than as anonymous pages.
 *  2. Dataset on the public endpoints. This site publishes six open,
 *     key-free, CORS-open feeds — five of Canadian government figures and one
 *     of the House of Commons' own record — that is a genuine dataset, and
 *     Dataset markup is how it becomes findable as one.
 *     For a site whose only real asset is checkability, being indexed as a
 *     data source is the discovery channel that actually fits.
 */

/**
 * The author, linked to the page about the author rather than to the home
 * page. Google's author guidance asks for "a web page that uniquely identifies
 * the author"; the home page identifies the publication, not the person.
 */
const PERSON = { '@type': 'Person', name: SITE.author, url: abs('/about') } as const;
const PUBLISHER = {
  '@type': 'Organization',
  name: SITE.name,
  url: SITE.origin,
  logo: { '@type': 'ImageObject', url: abs('/icon-512.png') },
} as const;

/** CC0 applies to everything here, and saying so machine-readably matters. */
const LICENCE = 'https://creativecommons.org/publicdomain/zero/1.0/';

export interface ArticleMeta {
  title: string;
  description: string;
  path: string;
  image: string;
  published: string;
  section: string;
  words?: number;
  /** Last substantive change, YYYY-MM-DD; the publication date when absent. */
  modified?: string;
}

type OgEntry = { src: string; variants?: Record<string, string> };

function articleImages(path: string) {
  const entry = (OG_MANIFEST as Record<string, OgEntry>)[path];
  const main = abs(entry?.src ?? path);
  const v = entry?.variants;
  if (!v) return main;
  return [v['1x1'], v['4x3'], v['16x9']].filter(Boolean).map((u) => abs(u!)).concat(main);
}

/**
 * The /about page as a ProfilePage whose subject is the author, which is what
 * Google reads an author's `url` against.
 */
export function profileSchema(path: string, description: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url: abs(path),
    description,
    mainEntity: { ...PERSON, email: `mailto:${SITE.email}`, worksFor: { '@type': 'Organization', name: SITE.name, url: SITE.origin } },
  };
}

export function articleSchema(a: ArticleMeta) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: a.title,
    description: a.description,
    url: abs(a.path),
    mainEntityOfPage: { '@type': 'WebPage', '@id': abs(a.path) },
    // The content-hashed card, the same URL og:image carries. The unhashed
    // copy exists only so old links resolve; it is the one platforms cache
    // stale, which is why the cards are hashed at all.
    // Google asks for the article image at 1x1, 4x3 and 16x9; the generator
    // draws each read's card at all three and records them in the manifest.
    image: articleImages(a.image),
    datePublished: a.published,
    dateModified: a.modified ?? a.published,
    author: PERSON,
    publisher: PUBLISHER,
    articleSection: a.section,
    inLanguage: 'en-CA',
    isAccessibleForFree: true,
    license: LICENCE,
    creditText: 'Public domain. No attribution required.',
    ...(a.words ? { wordCount: a.words } : {}),
  };
}

/**
 * The bodies whose tables the endpoints are built from. Each is a separate
 * Organization; the old markup joined two into one name ("Statistics Canada;
 * Bank of Canada") inside an Organization in isBasedOn, which schema.org does
 * not allow there (validator.schema.org: 7 errors across /sources and /record).
 */
const AGENCY = {
  statcan: { '@type': 'Organization', name: 'Statistics Canada', url: 'https://www.statcan.gc.ca/' },
  boc: { '@type': 'Organization', name: 'Bank of Canada', url: 'https://www.bankofcanada.ca/' },
  eccc: { '@type': 'Organization', name: 'Environment and Climate Change Canada', url: 'https://www.canada.ca/en/environment-climate-change.html' },
  fao: { '@type': 'Organization', name: 'Food and Agriculture Organization of the United Nations (AQUASTAT)', url: 'https://www.fao.org/aquastat/' },
  electionsAb: { '@type': 'Organization', name: 'Elections Alberta', url: 'https://www.elections.ab.ca/' },
  house: { '@type': 'Organization', name: 'House of Commons of Canada', url: 'https://www.ourcommons.ca/' },
} as const;
type Agency = keyof typeof AGENCY;

export interface DatasetMeta {
  name: string;
  description: string;
  endpoint: string;
  /**
   * The upstream tables and series, by the same IDs /sources prints and links.
   * Each becomes a Dataset in isBasedOn with the agency as its creator: the
   * site is the accurate creator of its own endpoint (the ratios, shares,
   * totals and fallbacks are its arithmetic), and credits the originals here.
   */
  basedOn: { id: string; agency: Agency }[];
  /** The page that describes this dataset, when it has its own. Omitted: /sources. */
  landing?: string;
  /** ISO-8601 repeat interval, e.g. "PT1H" */
  frequency: string;
  keywords: string[];
  /**
   * The one-line blurb /sources prints beside the endpoint. It lives here so
   * that the receipts page lists its endpoints FROM this array and cannot
   * omit one: it did, for as long as /api/water.json existed, because the list
   * there was typed by hand and said "four endpoints" while five shipped.
   */
  short: string;
  /**
   * Where the data is ABOUT, as plain text.
   *
   * Google's Dataset documentation accepts Text, a Place carrying `geo`, or a
   * GeoShape — and nothing else. It does NOT accept Country, which is what
   * this file emitted, and Search Console flagged all five datasets with
   * "Invalid object type for field spatialCoverage". Country is perfectly good
   * schema.org (it descends from Place); Google's Dataset parser is simply
   * narrower than schema.org, which is the trap.
   *
   * Text is used rather than a Place with a bounding box because a box means
   * typing four coordinates, and this repo does not type numbers it cannot
   * cite. Google documents the named-location form explicitly.
   *
   * It is per-dataset because it is NOT the same for all of them: the water
   * dataset covers Canada AND the United States, and saying "Canada" there was
   * wrong on the facts as well as the type.
   */
  spatialCoverage: string;
}

/**
 * `onPage` is the page this copy of the markup sits on. A dataset marked up on
 * a page that is not its landing page points there with sameAs, as Google
 * asks; the record's used to claim /sources as its url while sitting on
 * /record, with nothing tying the two copies together.
 */
export function datasetSchema(d: DatasetMeta, onPage = '/sources') {
  const landing = d.landing ?? '/sources';
  const slug = d.endpoint.replace(/^\/api\//, '').replace(/\.json$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    '@id': d.landing ? `${abs(landing)}#dataset` : `${abs('/sources')}#${slug}`,
    name: d.name,
    description: d.description,
    url: abs(landing),
    ...(onPage !== landing ? { sameAs: abs(landing) } : {}),
    license: LICENCE,
    isAccessibleForFree: true,
    creator: PERSON,
    publisher: PUBLISHER,
    keywords: d.keywords,
    spatialCoverage: d.spatialCoverage,
    includedInDataCatalog: { '@type': 'DataCatalog', name: `${SITE.name} — public figures`, url: abs('/sources') },
    distribution: [{
      '@type': 'DataDownload',
      encodingFormat: 'application/json',
      contentUrl: abs(d.endpoint),
    }],
    // Where the underlying numbers actually come from: each upstream table or
    // series as a Dataset, at the URL /sources links, credited to its agency.
    isBasedOn: d.basedOn.map((b) => ({
      '@type': 'Dataset',
      name: `${AGENCY[b.agency].name} ${b.id}`,
      ...(upstream(b.id) ? { url: upstream(b.id) } : {}),
      creator: AGENCY[b.agency],
    })),
  };
}

export const DATASETS: DatasetMeta[] = [
  {
    name: 'Recorded divisions of the House of Commons of Canada, 45th Parliament',
    description: 'Every recorded division of the 45th Parliament with every member\'s ballot, each party\'s majority position and dissent count, each member\'s party-line rate and the divisions where they broke with their party, and the party-vs-party agreement matrix. Counted from the House of Commons record as published by OpenParliament.ca; the party attributed to a member is the one they sat for on the day of the vote. Rebuilt after each sitting day.',
    endpoint: '/api/record.json',
    short: 'every recorded division and every ballot of the 45th Parliament, rebuilt after each sitting day',
    spatialCoverage: 'Canada',
    basedOn: [{ id: `votes/${SESSION}`, agency: 'house' }],
    landing: '/record',
    frequency: 'P1D',
    keywords: ['Canada', 'House of Commons', 'Parliament', 'recorded divisions', 'votes', 'members of Parliament', 'party discipline', 'open data'],
  },
  {
    name: 'Alberta referendum of 19 October 2026, by electoral division',
    description: 'The official count of all ten questions on Alberta\'s ballot of 19 October 2026, for each of the 87 electoral divisions: votes for each option, every ballot cast and the number of electors, with the full wording of each question. Question 10 asked whether Alberta should remain a province of Canada. Taken from the ten spreadsheets Elections Alberta publishes and checked against every printed total.',
    endpoint: '/api/alberta.json',
    short: 'the Alberta referendum of October 2026, ten questions by 87 divisions',
    spatialCoverage: 'Alberta, Canada',
    basedOn: [{ id: 'referendum/202610', agency: 'electionsAb' }],
    landing: '/record/alberta',
    frequency: 'P1Y',
    keywords: ['Alberta', 'Canada', 'referendum', '2026', 'separation', 'electoral divisions', 'election results', 'open data'],
  },
  {
    name: 'Renewable fresh water, Canada and the United States',
    description: 'Renewable internal freshwater resources per capita and in total, for Canada and the United States, from FAO AQUASTAT via the World Bank. One source, one reference year and one definition on both sides of the border, so the ratio between them is a figure anyone can reproduce in a single request.',
    endpoint: '/api/water.json',
    short: 'renewable fresh water, Canada and the United States, one source and one year',
    spatialCoverage: 'Canada and the United States',
    basedOn: [{ id: 'ER.H2O.INTR.PC', agency: 'fao' }, { id: 'ER.H2O.INTR.K3', agency: 'fao' }],
    frequency: 'P1Y',
    keywords: ['Canada', 'United States', 'fresh water', 'renewable water resources', 'AQUASTAT', 'per capita', 'open data'],
  },
  {
    name: 'Canadian economic figures, live',
    description: 'Real GDP, population, CPI, the policy interest rate and USD/CAD, read on request from Statistics Canada and the Bank of Canada. Each figure carries the reference period it describes and a flag saying whether it came back live.',
    endpoint: '/api/figures.json',
    short: 'GDP · population · CPI · policy rate · USD/CAD',
    spatialCoverage: 'Canada',
    basedOn: [
      { id: '36-10-0434', agency: 'statcan' }, { id: '17-10-0009', agency: 'statcan' }, { id: '18-10-0004', agency: 'statcan' },
      { id: 'V39079', agency: 'boc' }, { id: 'FXUSDCAD', agency: 'boc' },
    ],
    frequency: 'PT1H',
    keywords: ['Canada', 'GDP', 'population', 'inflation', 'CPI', 'exchange rate', 'open data'],
  },
  {
    name: 'Canadian river discharge, real time',
    description: 'Discharge in cubic metres per second at four gauges, one per major drainage basin — Fraser, Mackenzie, St. Lawrence and Ottawa — from the Environment and Climate Change Canada hydrometric network.',
    endpoint: '/api/rivers.json',
    short: 'river discharge, four gauges, every five minutes',
    spatialCoverage: 'Canada',
    basedOn: [{ id: 'hydrometric-realtime', agency: 'eccc' }],
    frequency: 'PT5M',
    keywords: ['Canada', 'hydrometric', 'river discharge', 'fresh water', 'open data'],
  },
  {
    name: 'Canadian merchandise exports by trading partner',
    description: 'Monthly merchandise exports, customs basis, seasonally adjusted, for nine principal trading partners, with year-over-year change and share.',
    endpoint: '/api/trade.json',
    short: 'merchandise exports by trading partner, monthly',
    spatialCoverage: 'Canada',
    basedOn: [{ id: '12-10-0011', agency: 'statcan' }],
    frequency: 'P1M',
    keywords: ['Canada', 'trade', 'exports', 'trading partners', 'open data'],
  },
  {
    name: 'Canadian provincial GDP and population',
    description: 'GDP at market prices and the most recent quarterly population estimate for all ten provinces.',
    endpoint: '/api/provinces.json',
    short: 'provincial GDP and population',
    spatialCoverage: 'Canada',
    basedOn: [{ id: '36-10-0222', agency: 'statcan' }, { id: '17-10-0009', agency: 'statcan' }],
    frequency: 'P1Y',
    keywords: ['Canada', 'provinces', 'GDP', 'population', 'open data'],
  },
];
