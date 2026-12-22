/**
 * The House, drawn. Every square is one member and nothing is decoration.
 *
 * In Westminster a recorded vote is a "division" because the members really
 * divide: they leave their seats, and the Yeas and the Nays gather on opposite
 * sides. These functions place the squares for both states. They hold no data
 * and touch no DOM, so the same geometry draws the still picture the server
 * renders (components/Division.astro), the moving one on /record/seat, the
 * picture a reader saves, and the share card. A page's picture and its script
 * cannot disagree about where a member stood.
 */

/** One party's ballots on one division: Yeas, Nays, and members who did neither (paired included). */
export interface Bench { p: string; y: number; n: number; a: number }
export type Side = 'S' | 'Y' | 'N' | 'A';
/** One member. x, y is the square's top left corner; k counts members within a party. */
export interface Slot { x: number; y: number; p: string; k: number; side: Side }
export interface Label { x: number; y: number; text: string; right: boolean }
export interface Plan { slots: Slot[]; labels: Label[]; size: number; you: { x: number; y: number; size: number } }

/** A bench this small has no majority to speak of; the same rule as record.ts. */
export const MIN_BENCH = 3;
/** Members with no party. They are drawn, and have no line, however many there are. */
export const IND = 'Ind.';

/** How a party's bench voted: its majority, or null when too few cast a ballot. Ties read Yea, as in record.ts. */
export const stood = (b: Bench): 'Y' | 'N' | null => (b.p === IND || b.y + b.n < MIN_BENCH ? null : b.y >= b.n ? 'Y' : 'N');

/** "Liberal:167:0:2|…" — how a division is carried in markup, so no figure ever sits in a script. */
export const pack = (bs: Bench[]) => bs.map((b) => `${b.p}:${b.y}:${b.n}:${b.a}`).join('|');
export const unpack = (s: string): Bench[] => s.split('|').map((r) => { const [p, y, n, a] = r.split(':'); return { p, y: +y, n: +n, a: +a }; });

interface Block { p: string; n: number; from: number; side: Side }
const LABEL = 17, GAP = 7;

/**
 * Blocks into rows. A large bench takes a row of its own; benches of eight or
 * fewer share one, because on a 320px phone five labels stacked one to a line
 * left the members themselves three pixels tall.
 */
function rows(bs: Block[], w: number, s: number): Array<Array<Block & { at: number }>> {
  const out: Array<Array<Block & { at: number }>> = [];
  let x = Infinity;
  for (const b of bs) {
    const wide = b.n > 8 ? Infinity : Math.max(b.n * s, 31) + 7;
    if (x + wide > w + 7) { out.push([]); x = 0; }
    out[out.length - 1].push({ ...b, at: x });
    x += wide;
  }
  return out;
}
const deep = (row: Block[], w: number, s: number) => Math.ceil(Math.max(...row.map((b) => b.n)) / Math.max(1, Math.floor(w / s))) * s;
/** Height of a stack of party blocks at pitch s in a column w wide. */
const tall = (bs: Block[], w: number, s: number) => rows(bs, w, s).reduce((h, r) => h + LABEL + deep(r, w, s) + GAP, 0);

/**
 * Places members in a w by h box. Undivided, the government sits to the
 * Speaker's right (the viewer's left, the Speaker being at the head of the
 * room) and everyone else faces it. Divided, the Yeas stand left and the Nays
 * right, by party, so a member who broke ranks is a square in the other lobby
 * and needs no special mark. Members who did not vote wait along the foot.
 */
export function plan(benches: Bench[], w: number, h: number, divided: boolean, you: Side = 'S'): Plan {
  const aisle = Math.max(34, Math.min(72, w * 0.09)), col = (w - aisle) / 2;
  const sat: Block[] = benches.map((b) => ({ p: b.p, n: b.y + b.n + b.a, from: 0, side: 'S' as Side })).filter((b) => b.n);
  const left: Block[] = divided ? benches.filter((b) => b.y).map((b) => ({ p: b.p, n: b.y, from: 0, side: 'Y' })) : sat.slice(0, 1);
  const right: Block[] = divided ? benches.filter((b) => b.n).map((b) => ({ p: b.p, n: b.n, from: b.y, side: 'N' })) : sat.slice(1);
  const out = divided ? benches.reduce((t, b) => t + b.a, 0) : 0;

  // The largest pitch at which both sides, and the foot, fit.
  let s = 30, foot = 0;
  for (; s > 3; s -= 0.25) {
    foot = divided ? LABEL + Math.ceil(Math.max(out, 1) / Math.floor(w / s)) * s + GAP : 0;
    if (Math.max(tall(left, col, s), tall(right, col, s)) + foot <= h) break;
  }
  const size = s * 0.74, per = Math.max(1, Math.floor(col / s));
  const slots: Slot[] = [], labels: Label[] = [];

  // Members fill from the aisle outward, so both sides face each other.
  const stack = (bs: Block[], toLeft: boolean) => {
    let y = 0;
    for (const row of rows(bs, col, s)) {
      for (const b of row) {
        const edge = toLeft ? col - b.at : col + aisle + b.at;
        labels.push({ x: edge, y: y + LABEL - 6, text: `${b.p} ${b.n}`, right: toLeft });
        for (let i = 0; i < b.n; i++) {
          const c = i % per, r = Math.floor(i / per);
          slots.push({ x: toLeft ? edge - c * s - size : edge + c * s, y: y + LABEL + r * s, p: b.p, k: b.from + i, side: b.side });
        }
      }
      y += LABEL + deep(row, col, s) + GAP;
    }
  };
  stack(left, true); stack(right, false);

  if (out) {
    const row = Math.floor(w / s), top = h - foot;
    labels.push({ x: w / 2, y: top + LABEL - 6, text: `Did not vote ${out}`, right: false });
    let i = 0;
    for (const b of benches) for (let k = 0; k < b.a; k++, i++) {
      const inRow = Math.min(row, out - Math.floor(i / row) * row);
      slots.push({ x: w / 2 - (inRow * s) / 2 + (i % row) * s, y: top + LABEL + Math.floor(i / row) * s, p: b.p, k: b.y + b.n + k, side: 'A' });
    }
  }

  // You stand in the aisle, where nobody else can. Voting moves you to its edge.
  const me = Math.max(size * 1.5, 13);
  const mid = w / 2 - me / 2, lean = Math.max(0, aisle / 2 - me / 2 - 6);
  return { slots, labels, size, you: { x: mid + (you === 'Y' ? -lean : you === 'N' ? lean : 0), y: LABEL, size: me } };
}

/** A reader's ballots against one string of someone else's: how many both cast, and how many agree. */
export function compare(mine: string, theirs: string): { both: number; same: number } {
  let both = 0, same = 0;
  for (let i = 0; i < mine.length; i++) {
    if (!'YN'.includes(mine[i]) || !'YN'.includes(theirs[i] ?? '-')) continue;
    both++; if (mine[i] === theirs[i]) same++;
  }
  return { both, same };
}
