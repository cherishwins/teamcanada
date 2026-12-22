#!/usr/bin/env node
/**
 * Opens a GitHub issue when something that keeps this site true has stopped,
 * and closes it when it starts again.
 *
 * Every failure this repo has had in the background was silent to the site:
 * the record bot failed every morning for 24 days (26 Nov to 19 Dec 2026)
 * while /record showed a stale count with no notice; Vercel stopped building
 * on 2 December and production served an old build for three weeks while CI
 * went green; four review dates were found only when they had already
 * failed the build. Each was in a place a person had to go and look. An
 * issue on the repository is the one place that comes to them, by email,
 * free, with nothing new to sign up for.
 *
 *   node tools/watch.cjs daily   review dates due within 30 days or passed,
 *                                and whether main's head has a Vercel deploy
 *   node tools/watch.cjs run     after a workflow run (WF_* env, see watch.yml):
 *                                a failure opens or updates an issue, the next
 *                                success closes it
 *
 * Every call goes through the `gh` CLI, which reads GH_TOKEN in Actions and
 * the developer's login elsewhere. DRY_RUN=1 reads everything and writes
 * nothing, printing what it would do; run it that way before trusting it.
 *
 * One open issue per problem, found by a marker in its body
 * (<!-- watch:KEY -->), so a daily check that keeps failing comments at most
 * once a week instead of opening an issue a day.
 */
const { execFileSync } = require('node:child_process');

const REPO = process.env.GITHUB_REPOSITORY || 'cherishwins/teamcanada';
const DRY = process.env.DRY_RUN === '1';
const LABEL = 'watch';
const AHEAD_DAYS = 30;
const DEPLOY_GRACE_MIN = Number(process.env.DEPLOY_GRACE_MIN ?? 45);
const DAY = 86_400_000;

function gh(args, input) {
  const out = execFileSync('gh', ['api', ...args], { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] });
  return out.trim() ? JSON.parse(out) : null;
}
const write = (what, args, body) => {
  if (DRY) { console.log(`[dry run] would ${what}`); return null; }
  return gh([...args, '--input', '-'], JSON.stringify(body));
};

const marker = (key) => `<!-- watch:${key} -->`;
let openCache;
function openIssues() {
  if (!openCache) {
    openCache = [];
    for (let page = 1; page < 20; page++) {
      const batch = gh([`repos/${REPO}/issues?state=open&labels=${LABEL}&per_page=100&page=${page}`]);
      openCache.push(...batch.filter((i) => !i.pull_request));
      if (batch.length < 100) break;
    }
  }
  return openCache;
}
const findIssue = (key) => openIssues().find((i) => (i.body || '').includes(marker(key)));

function ensureLabel() {
  try { gh([`repos/${REPO}/labels/${LABEL}`]); }
  catch { write(`create the "${LABEL}" label`, ['-X', 'POST', `repos/${REPO}/labels`], { name: LABEL, color: 'C8102E', description: 'Opened and closed by tools/watch.cjs' }); }
}

/** Open an issue for KEY, or, if one is open, comment on it at most every `quietDays`. */
function raise(key, title, body, quietDays = 0) {
  const found = findIssue(key);
  if (!found) {
    write(`open "${title}"`, ['-X', 'POST', `repos/${REPO}/issues`], { title, body: `${body}\n\n${marker(key)}`, labels: [LABEL] });
    console.log(`opened: ${title}`);
    return;
  }
  const last = Date.parse(found.updated_at);
  if (quietDays && Date.now() - last < quietDays * DAY) { console.log(`still open, quiet: #${found.number} ${title}`); return; }
  write(`comment on #${found.number}`, ['-X', 'POST', `repos/${REPO}/issues/${found.number}/comments`], { body });
  console.log(`still open, commented: #${found.number} ${title}`);
}

/** Close KEY's issue, if one is open, saying why. */
function settle(key, why) {
  const found = findIssue(key);
  if (!found) return;
  write(`comment on #${found.number}`, ['-X', 'POST', `repos/${REPO}/issues/${found.number}/comments`], { body: why });
  write(`close #${found.number}`, ['-X', 'PATCH', `repos/${REPO}/issues/${found.number}`], { state: 'closed', state_reason: 'completed' });
  console.log(`closed: #${found.number} ${found.title}`);
}

// ── daily ──────────────────────────────────────────────────────────────────
function reviewDates() {
  const figures = require('./load-ts.cjs')('figures');
  const today = new Date().toISOString().slice(0, 10);
  const horizon = new Date(Date.now() + AHEAD_DAYS * DAY).toISOString().slice(0, 10);
  const dated = Object.entries(figures).filter(([, f]) => f && typeof f === 'object' && typeof f.reviewBy === 'string');
  if (dated.length === 0) throw new Error('watch: found no figure with a reviewBy in src/lib/figures.ts; the module changed shape and this check went blind.');
  for (const [name, f] of dated) {
    const key = `review:${name}`;
    if (f.reviewBy > horizon) { settle(key, `\`${name}\` now carries \`reviewBy: '${f.reviewBy}'\`, more than ${AHEAD_DAYS} days out. Closing.`); continue; }
    const passed = f.reviewBy < today;
    const title = `Re-read ${name} (${f.display}) ${passed ? `: its review date ${f.reviewBy} has passed` : `by ${f.reviewBy}`}`;
    raise(key, title, [
      passed
        ? `\`${name}\` in \`src/lib/figures.ts\` was due for review on **${f.reviewBy}**. \`check-figures\` now fails every build, the record bot's included, until it is re-read.`
        : `\`${name}\` in \`src/lib/figures.ts\` is due for review on **${f.reviewBy}**. The day after, \`check-figures\` fails every build, the record bot's included.`,
      '',
      `**Now printed:** ${f.display} (${f.source}, ${f.period})`,
      '',
      `**What to do:** ${f.reviewNote || 'No reviewNote was left. Re-read the source, and leave one.'}`,
      '',
      'Read the new edition, not just the number: the claims around it may have moved too (see "Two sessions did the 21 December 2026 repair" in CLAUDE.md).',
    ].join('\n'), passed ? 1 : 7);
  }
  console.log(`review dates: ${dated.length} checked, horizon ${horizon}`);
}

function deploy() {
  const head = gh([`repos/${REPO}/commits/main`]);
  const age = (Date.now() - Date.parse(head.commit.committer.date)) / 60_000;
  const sha = head.sha.slice(0, 7);
  if (age < DEPLOY_GRACE_MIN) { console.log(`deploy: main ${sha} is ${Math.round(age)} min old, too new to judge`); return; }
  const statuses = gh([`repos/${REPO}/commits/${head.sha}/statuses?per_page=100`]);
  const vercel = statuses.filter((s) => /vercel/i.test(s.context));
  const ok = vercel.some((s) => s.state === 'success');
  if (ok) { console.log(`deploy: main ${sha} deployed`); settle('deploy', `main's head ${sha} carries a successful Vercel status. Closing.`); return; }
  const states = vercel.length ? vercel.map((s) => s.state).join(', ') : 'no Vercel status at all';
  raise('deploy', 'Production is not deploying main', [
    `main's head is [${sha}](https://github.com/${REPO}/commit/${head.sha}), committed ${Math.round(age / 60)} hours ago, and it has ${states}.`,
    '',
    'From 2 December 2026 Vercel\'s Git integration stopped building this repo with no error anywhere, while CI stayed green, and production served a three-week-old build. This is what that looked like. Check the project\'s Git connection in Vercel (jpandajames/teamcanada); reconnecting builds nothing by itself, so push or redeploy afterwards. See "A green merge is not a deploy" in CLAUDE.md.',
  ].join('\n'), 7);
}

// ── after a workflow run ───────────────────────────────────────────────────
function run() {
  const { WF_NAME: name, WF_CONCLUSION: conclusion, WF_URL: url, WF_BRANCH: branch, WF_EVENT: event } = process.env;
  if (!name || !conclusion) throw new Error('watch run: WF_NAME and WF_CONCLUSION are required');
  // verify runs on every PR, where red is a review's business, not an alarm.
  if (name === 'verify' && (branch !== 'main' || event === 'pull_request')) { console.log(`skip: verify on ${branch} (${event})`); return; }
  const key = `workflow:${name}`;
  const why = {
    record: 'While this is red, /record and /api/record.json stop moving and nothing on the page says so.',
    weekly: 'The weekly checks prove the live site: external links, the CSP against real vendors, the one-URL redirects and security.txt\'s expiry.',
    verify: 'main failed its own sweep, so what is deployed may not be what passed review.',
  }[name] || '';
  if (conclusion === 'failure' || conclusion === 'timed_out') {
    raise(key, `The ${name} workflow is failing`, `The [\`${name}\` run](${url}) ended **${conclusion}**${branch ? ` on \`${branch}\`` : ''}. ${why}`.trim());
  } else if (conclusion === 'success') {
    settle(key, `The [\`${name}\` run](${url}) passed. Closing.`);
  } else console.log(`skip: ${name} ${conclusion}`);
}

const mode = process.argv[2];
ensureLabel();
if (mode === 'daily') { reviewDates(); deploy(); }
else if (mode === 'run') run();
else { console.error('usage: node tools/watch.cjs daily|run'); process.exit(2); }
