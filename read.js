import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const EMPTY = 'No OMP numbers found. Run "omp stats" once, then try again. New to OMP? https://omp.sh';
const DAY = 86400000;
const HOME = homedir();
const ORCA_ROOT = process.platform === 'win32' ? process.env.APPDATA || join(HOME, 'AppData', 'Roaming')
  : process.platform === 'darwin' ? join(HOME, 'Library', 'Application Support')
  : process.env.XDG_CONFIG_HOME || join(HOME, '.config');
const FAMILIES = ['Opus', 'Sonnet', 'Haiku', 'GPT', 'Gemini', 'Grok', 'DeepSeek', 'Qwen', 'Kimi', 'GLM', 'Llama', 'Mistral', 'MiniMax'];
const MODEL = new RegExp(FAMILIES.join('|'), 'i');
const FAMILY = new Map(FAMILIES.map(name => [name.toLowerCase(), name]));
const COUNT = new Intl.NumberFormat('en-US');
const SHORT = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 3 });
const SPOKEN = new Intl.NumberFormat('en-US', { notation: 'compact', compactDisplay: 'long', maximumSignificantDigits: 3 });
const PHRASE = /(?<![\p{L}\p{M}\p{N}_])(?:let(?:['’]s go|s ?go)|fix|please|why)(?![\p{L}\p{M}\p{N}_])/giu;

function orcaAgents(file) {
  const paths = file !== undefined ? [file] : ['orca', 'Orca'].map(name => join(ORCA_ROOT, name, 'orca-stats.json'));
  for (const path of paths) {
    try {
      const agents = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')).aggregates?.totalAgentsSpawned;
      if (Number.isSafeInteger(agents) && agents > 0) return agents;
    } catch {
      // Orca is optional, including while it replaces its stats file.
    }
  }
  return 0;
}

function optional(query) {
  try {
    return query();
  } catch (error) {
    if (error.code !== 'ERR_SQLITE_ERROR' || !/^no such (?:table|column):/.test(error.message)) throw error;
  }
}

function units(n, label) {
  return `${n} ${label}${n === 1 ? '' : 's'}`;
}

function span(first, last) {
  const days = Math.max(1, Math.floor((last - first) / DAY));
  if (days < 14) return units(days, 'day');
  if (days < 70) return units(Math.floor(days / 7), 'week');
  return units(Math.floor(days / 15) / 2, 'month');
}

function per(n, max) {
  let scale = 1;
  while (n / scale > max) scale *= 10;
  return scale;
}

function line(prefix, n, suffix, format = COUNT) {
  const text = prefix + format.format(n) + suffix;
  return text.length <= 42 ? text : prefix + SHORT.format(n) + suffix;
}

function boss({ agents, aborted, replies, night, users, tokens, yelling, words }) {
  if (agents >= 1000) return ['SWARM LORD', 'Never Works Alone'];
  if (aborted >= 50 && aborted * 100 >= replies * 3) return ['KILL SWITCH', 'Changed Their Mind Again'];
  if (users && night * 5 >= users) return ['MIDNIGHT BOSS', 'Sleeps When It Compiles'];
  if (tokens >= 5e9) return ['TOKEN WHALE', 'The Cache Works Hard'];
  if (users && yelling * 20 >= users) return ['CAPS LOCK', 'We Heard You'];
  if (users && words >= users * 150) return ['THE NOVELIST', 'Chapter One, Again'];
  if (users && replies >= users * 60) return ['GHOST BOSS', 'Seen 3 Hours Ago'];
  return ['NEW BOSS', 'Just Getting Started'];
}

function review({ stopped, replies, words, phrases, night, streak, agents, yelling, failed, biggest }) {
  const lines = [];
  if (stopped) {
    const [family, n] = stopped;
    lines.push(['Knows what each model is best at.', line(`Still stopped ${family} `, n, ' times.')]);
  }
  const candidates = [];
  const add = (yes, good, bad, quote = false) => {
    if (yes) candidates.push({ pair: [good, bad], quote });
  };
  add(phrases.go >= 10, line('Says "let\'s go." ', phrases.go, ' times.'), 'We were already going.', true);
  add(night >= 20, 'Always there for us.', line('', night, ' messages after midnight.'));
  add(streak >= 7, line('Never misses a day. ', streak, ' in a row.'), 'HR would like a word.');
  add(agents >= 50, line('Trusts the team. ', agents, ' agents.'), 'Learned none of our names.');
  add(phrases.fix >= 10, line('Very clear. Said "fix" ', phrases.fix, ' times.'), 'Never said what.', true);
  add(phrases.please >= 10, line('So polite. Said "please" ', phrases.please, ' times.'), 'We still had to redo it.', true);
  add(phrases.why >= 10, line('Curious. Asked "why" ', phrases.why, ' times.'), 'We also wanted to know.', true);
  add(yelling >= 5, 'Passionate communicator.', line('', yelling, ' messages in all caps.'));
  add(failed >= 20, 'Lets us make mistakes.', line('', failed, ' of them are on record.'));
  add(biggest > 0, line('Big day once. ', biggest, ' tokens.', SPOKEN), 'It was one small change.');
  add(true, line('Gave us a chance. ', replies, ' replies.'), 'We are still in training.');
  let quoted = false;
  while (lines.length < 3 && candidates.length) {
    const next = candidates.findIndex(({ quote }) => !quoted || !quote);
    const [{ pair, quote }] = candidates.splice(next < 0 ? 0 : next, 1);
    lines.push(pair);
    quoted ||= quote;
  }
  // Thin schemas can have fewer than three recorded talking points.
  if (lines.length < 3) lines.push(['Keeps us on our toes.', 'We took that literally.']);
  if (lines.length < 3) lines.push(['Makes room for questions.', 'We have one more.']);
  lines.push(words >= 5000
    ? [line('Writes detailed briefs. ', words, ' words.'), 'Spelling sold separately.']
    : [line('Keeps it short. ', words, ' words in total.'), 'We guessed the rest.']);
  return lines;
}

export function read(options) {
  return readReport(options).data;
}

export function readReport({ db = join(HOME, '.omp', 'stats.db'), orcaFile, handle = '', now = Date.now() } = {}) {
  let conn;
  try {
    conn = new DatabaseSync(db, { readOnly: true });
    conn.exec('PRAGMA busy_timeout = 2500; BEGIN');
    const get = sql => optional(() => conn.prepare(sql).get());
    const rows = sql => optional(() => conn.prepare(sql).iterate());
    const replies = get('SELECT COUNT(*) AS n FROM messages')?.n ?? 0;
    if (!replies) throw new Error(EMPTY);
    const { first, last } = get('SELECT MIN(timestamp) AS first, MAX(timestamp) AS last FROM messages') ?? {};
    const tokens = get('SELECT TOTAL(total_tokens) AS n FROM messages')?.n ?? 0;
    const cache = get('SELECT TOTAL(cache_read_tokens) AS n FROM messages')?.n ?? 0;
    const aborted = get("SELECT COUNT(*) AS n FROM messages WHERE stop_reason = 'aborted'")?.n ?? 0;
    const orcaCount = orcaAgents(orcaFile);
    const agents = orcaCount || Math.max(1, get("SELECT COUNT(DISTINCT session_file) AS n FROM messages WHERE agent_type != 'main'")?.n ?? 0);
    const users = get('SELECT COUNT(*) AS n FROM user_messages')?.n ?? 0;
    const words = get('SELECT TOTAL(words) AS n FROM user_messages')?.n ?? 0;
    const yelling = get('SELECT COUNT(*) AS n FROM user_messages WHERE yelling > 0')?.n ?? 0;
    const night = get("SELECT COUNT(*) AS n FROM user_messages WHERE strftime('%H', timestamp / 1000.0, 'unixepoch', 'localtime') < '04'")?.n ?? 0;
    const failed = get('SELECT COUNT(*) AS n FROM tool_calls WHERE is_error = 1')?.n ?? 0;

    let stopped;
    if (aborted >= 5) {
      const counts = new Map();
      for (const { model, n } of rows("SELECT model, COUNT(*) AS n FROM messages WHERE stop_reason = 'aborted' GROUP BY model") ?? []) {
        const key = MODEL.exec(model ?? '')?.[0].toLowerCase();
        const family = FAMILY.get(key) ?? 'one model';
        counts.set(family, (counts.get(family) ?? 0) + n);
      }
      for (const family of [...FAMILIES, 'one model']) {
        const n = counts.get(family) ?? 0;
        if (n > (stopped?.[1] ?? 0)) stopped = [family, n];
      }
    }

    const phrases = { go: 0, fix: 0, please: 0, why: 0 };
    for (const { prose } of rows('SELECT prose FROM user_messages WHERE prose IS NOT NULL') ?? []) {
      PHRASE.lastIndex = 0;
      let match;
      while ((match = PHRASE.exec(prose))) {
        const word = match[0].toLowerCase();
        phrases[word.startsWith('let') ? 'go' : word]++;
      }
    }

    const date = "date(timestamp / 1000.0, 'unixepoch', 'localtime')";
    const daily = total => `SELECT ${date} AS day, ${total} AS tokens FROM messages WHERE day IS NOT NULL GROUP BY day ORDER BY day`;
    let streak = 0, run = 0, previous, biggest = 0;
    for (const { day, tokens: n } of rows(daily('TOTAL(total_tokens)')) ?? rows(daily('0')) ?? []) {
      const at = Date.parse(day);
      run = at - previous === DAY ? run + 1 : 1;
      previous = at;
      streak = Math.max(streak, run);
      biggest = Math.max(biggest, n);
    }

    const [type, aka] = boss({ agents, aborted, replies, night, users, tokens, yelling, words });
    const stars = 4.5 - Number(aborted * 20 >= replies) - Number(users > 0 && night * 4 >= users);
    const name = handle.trim().replace(/^@+/, '');
    const data = {
      handle: name ? `@${name}` : '',
      tokens,
      perDot: per(tokens, 60000),
      freshShare: tokens ? Number(Math.max(0, Math.min(1, 1 - cache / tokens)).toFixed(4)) : 0,
      period: span(first ?? 0, last ?? 0),
      agents,
      perOrca: per(agents, 20000),
      type,
      aka: `a.k.a. ${aka}`,
      stars,
      command: 'npx github:Dylansius11/boss-review',
      lines: review({ stopped, replies, words, phrases, night, streak, agents, yelling, failed, biggest }),
      orca: orcaCount > 0,
    };
    const stale = last != null && now - last > 2 * DAY
      ? new Date(last).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '';
    return { data, stale };
  } catch {
    throw new Error(EMPTY);
  } finally {
    conn?.close();
  }
}
