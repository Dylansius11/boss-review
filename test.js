import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { EMPTY, read } from './read.js';

const BIN = fileURLToPath(new URL('./bin.js', import.meta.url));
const TIME = new Date(2025, 0, 15, 12).getTime();
const NIGHT = new Date(2025, 0, 15, 3, 59).getTime();
const KEYS = ['handle', 'tokens', 'perDot', 'freshShare', 'period', 'agents', 'perOrca', 'type', 'aka', 'stars', 'command', 'lines', 'orca'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1sAAAAASUVORK5CYII=', 'base64');

function workspace(t) {
  // A supplied directory keeps the generated fixtures available for inspection.
  const keepIn = process.env.BOSS_REVIEW_TEST_TMP;
  const root = mkdtempSync(join(keepIn || tmpdir(), 'boss-review-'));
  if (!keepIn) t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function createDb(path, seed) {
  const conn = new DatabaseSync(path);
  try {
    conn.exec('BEGIN');
    seed(conn);
    conn.exec('COMMIT');
  } finally {
    conn.close();
  }
}

function readDb(db, options = {}) {
  return read({ db, orcaFile: `${db}.no-orca`, now: TIME, ...options });
}

function runCli(...args) {
  const result = spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8', timeout: 10000 });
  assert.ok(!result.error, 'CLI should start and finish');
  return result;
}

async function startServer(t, db, ...args) {
  const child = spawn(process.execPath, [BIN, '--no-open', '--db', db, '--orca', `${db}.no-orca`, ...args], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const output = { stdout: '', stderr: '' };
  const closed = once(child, 'close');
  const ready = new Promise((resolve, reject) => {
    child.stdout.setEncoding('utf8').on('data', text => {
      output.stdout += text;
      const match = /^http:\/\/127\.0\.0\.1:(\d+)\r?$/m.exec(output.stdout);
      if (match) resolve(Number(match[1]));
    });
    closed.then(() => reject(new Error('Server exited before announcing a port.')), reject);
  });
  child.stderr.setEncoding('utf8').on('data', text => { output.stderr += text; });
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await closed;
    return output;
  };
  const timeout = setTimeout(() => child.kill(), 10000);
  t.after(stop);
  try {
    return { port: await ready, stop };
  } finally {
    clearTimeout(timeout);
  }
}

// Pass the raw path to node:http: URL and fetch normalize traversal segments.
function get(port, path, { host = `127.0.0.1:${port}`, method = 'GET' } = {}) {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers: { host } }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.setTimeout(5000, () => req.destroy(new Error('Timed out waiting for the local server.')));
    req.on('error', reject);
    req.end();
  });
}

function noLeaks(body, secrets, surface) {
  // Assertion failures identify the surface, not the sensitive value.
  assert.ok(secrets.every(secret => !body.includes(secret)), `${surface} contains private fixture text`);
}

function failed(result, expected, secrets) {
  noLeaks(result.stdout, secrets, 'stdout');
  noLeaks(result.stderr, secrets, 'stderr');
  assert.equal(result.status, 1);
  assert.ok(['', 'Asking your agents about you...\n'].includes(result.stdout), 'nothing but the waiting line before a failure');
  const lines = result.stderr.trim().split(/\r?\n/);
  assert.equal(lines[0], expected);
  // SQLite may emit its standard experimental warning on the earliest supported Node 22 releases.
  assert.ok(lines.slice(1).every(line => /^\(node:\d+\) ExperimentalWarning: SQLite is an experimental feature(?: and might change at any time)?$/.test(line)
    || /^\(Use `node --trace-warnings \.\.\.` to show where the warning was created\)$/.test(line)), 'unexpected diagnostic');
}

function oldDb(path) {
  createDb(path, conn => conn.exec(`CREATE TABLE messages (timestamp INTEGER, total_tokens INTEGER);
    INSERT INTO messages VALUES (${TIME}, 40000)`));
  return path;
}

function statsDb(path, { replies = 1, users = 0, tokens = 0, aborted = 0, night = 0, yelling = 0, words = 0 } = {}) {
  createDb(path, conn => {
    conn.exec(`CREATE TABLE messages (timestamp INTEGER, total_tokens INTEGER, stop_reason TEXT, model TEXT);
      CREATE TABLE user_messages (timestamp INTEGER, words INTEGER, yelling INTEGER);`);
    const reply = conn.prepare('INSERT INTO messages VALUES (?, ?, ?, ?)');
    for (let i = 0; i < replies; i++) reply.run(TIME, i ? 0 : tokens, i < aborted ? 'aborted' : 'stop', 'claude-sonnet');
    const user = conn.prepare('INSERT INTO user_messages VALUES (?, ?, ?)');
    for (let i = 0; i < users; i++) user.run(i < night ? NIGHT : TIME, i ? 0 : words, Number(i < yelling));
  });
  return path;
}

test('private columns never leave the reader or the real CLI server', async t => {
  const root = workspace(t);
  const db = join(root, 'stats.db');
  const pic = join(root, 'portrait.png');
  writeFileSync(pic, PNG);
  const secrets = [];
  function privateText(text) {
    secrets.push(text);
    return text;
  }
  createDb(db, conn => {
    conn.exec(`CREATE TABLE messages (timestamp INTEGER, total_tokens INTEGER, cache_read_tokens INTEGER, stop_reason TEXT,
      agent_type TEXT, session_file TEXT, folder TEXT, entry_id TEXT, provider TEXT, model TEXT, error_message TEXT);
      CREATE TABLE user_messages (timestamp INTEGER, words INTEGER, yelling INTEGER, prose TEXT);
      CREATE TABLE tool_calls (is_error INTEGER, tool_name TEXT);`);
    const reply = conn.prepare('INSERT INTO messages VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (let i = 0; i < 6; i++) {
      reply.run(TIME, 10000, 1234, i < 5 ? 'aborted' : privateText('private-stop-reason-7f1'),
        i < 5 ? 'subagent' : privateText('private-agent-kind-952'), privateText(`/home/fake-user/private-session-${i}`),
        privateText(`fictional-client-repo-813-${i}`), privateText(`fake.entry.${i}@private.invalid`),
        privateText(`fixture-provider-id-92a-${i}`), privateText(`internal-model-c781-${i}`),
        privateText(`FAKE_API_KEY_NO_ACCESS_6a55_${i}`));
    }
    conn.prepare('INSERT INTO user_messages VALUES (?, ?, ?, ?)').run(TIME, 5000, 0,
      `${privateText('Never quote these fixture-only words 2e95')}. ${"LET'S GO, let’s go, lets go, letsgo. ".repeat(3)} let'sgo outletsgo letsgoing.`);
    conn.prepare('INSERT INTO tool_calls VALUES (?, ?)').run(1, privateText('fixture-client-tool-cf7'));
  });
  const data = readDb(db, { handle: '@@display-name' });
  noLeaks(JSON.stringify(data), secrets, 'reader');
  assert.deepEqual(Object.keys(data).sort(), [...KEYS].sort());
  assert.equal(data.handle, '@display-name');
  assert.equal(data.tokens, 60000);
  assert.equal(data.perDot, 1);
  assert.equal(data.freshShare, 0.8766);
  assert.equal(data.agents, 6);
  assert.equal(data.orca, false);
  assert.deepEqual(data.lines[0], ['Knows what each model is best at.', 'Still stopped one model 5 times.']);
  assert.deepEqual(data.lines[1], ['Says "let\'s go." 12 times.', 'We were already going.']);
  assert.deepEqual(data.lines[3], ['Writes detailed briefs. 5,000 words.', 'Spelling sold separately.']);
  const cli = runCli('--json', '--db', db, '--orca', `${db}.no-orca`, '--handle', '@@display-name');
  noLeaks(cli.stdout, secrets, 'JSON stdout');
  noLeaks(cli.stderr, secrets, 'JSON stderr');
  assert.equal(cli.status, 0);
  assert.deepEqual(JSON.parse(cli.stdout), data);

  const server = await startServer(t, db, '--pic', pic, '--handle', '@@display-name');
  const [doc, json, portrait, head] = await Promise.all([
    get(server.port, '/'), get(server.port, '/data.json'), get(server.port, '/pic'),
    get(server.port, '/data.json', { method: 'HEAD' }),
  ]);
  const output = await server.stop();
  for (const [surface, text] of Object.entries({ '/': doc.body, '/data.json': json.body, '/pic': portrait.body,
    'HEAD /data.json': head.body, ...output })) noLeaks(text, secrets, surface);
  assert.ok([200, 404].includes(doc.status), 'index.html is optional in the test fixture');
  assert.equal(json.status, 200);
  assert.deepEqual(JSON.parse(json.body), data);
  assert.equal(json.headers['content-type'], 'application/json');
  assert.equal(json.headers['cache-control'], 'no-store');
  assert.equal(json.headers['x-content-type-options'], 'nosniff');
  assert.equal(portrait.status, 200);
  assert.equal(portrait.headers['content-type'], 'image/png');
  assert.deepEqual(portrait.body, PNG);
  assert.equal(head.status, 200);
  assert.equal(head.body.length, 0);
});

test('oldest schema still gives four pairs and valid stars', t => {
  const root = workspace(t);
  const data = readDb(oldDb(join(root, 'old.db')));
  assert.equal(data.type, 'NEW BOSS');
  assert.equal(data.handle, '');
  assert.equal(data.period, '1 day');
  assert.equal(data.agents, 1);
  assert.equal(data.stars, 4.5);
  assert.equal(data.lines.length, 4);
  assert.ok(data.lines.every(pair => pair.length === 2 && pair.every(Boolean)));
});

test('empty and missing databases both fail with one friendly message', t => {
  const root = workspace(t);
  const empty = join(root, 'empty.db');
  createDb(empty, conn => conn.exec('CREATE TABLE messages (timestamp INTEGER, total_tokens INTEGER)'));
  for (const db of [empty, join(root, 'missing.db')]) {
    assert.throws(() => readDb(db), { message: EMPTY });
    failed(runCli('--json', '--db', db), EMPTY, [db, root]);
  }
});

test('the loopback server refuses foreign hosts, raw path escapes and non-read requests', async t => {
  const db = oldDb(join(workspace(t), 'old.db'));
  const { port } = await startServer(t, db);
  const entries = [
    ['/data.json', { host: 'foreign.invalid' }, 403],
    ['/../package.json', {}, 404],
    ['/%2e%2e/', {}, 404],
    ['/data.json', { method: 'POST' }, 405],
    ['/pic', {}, 404],
  ];
  await Promise.all(entries.map(async ([path, options, code]) => {
    const response = await get(port, path, options);
    assert.equal(response.status, code);
    assert.equal(response.body.length, 0);
    assert.equal(response.headers['x-content-type-options'], 'nosniff');
  }));
  assert.equal((await get(port, '/data.json', { host: `localhost:${port}` })).status, 200);
});

test('type precedence and stars honor thresholds immediately below and at each cutoff', t => {
  const root = workspace(t);
  const orcaFile = join(root, 'orca-stats.json');
  const cases = [
    ['swarm below', { agents: 999, tokens: 5e9 }, 'TOKEN WHALE', 4.5],
    ['swarm at', { agents: 1000, aborted: 50, replies: 1000 }, 'SWARM LORD', 3.5],
    ['kill minimum count below', { aborted: 49, replies: 1000 }, 'NEW BOSS', 4.5],
    ['kill ratio below', { aborted: 50, replies: 1667 }, 'NEW BOSS', 4.5],
    ['kill ratio at', { aborted: 51, replies: 1700, users: 100, night: 20 }, 'KILL SWITCH', 4.5],
    ['kill minimum count at', { aborted: 50, replies: 1666 }, 'KILL SWITCH', 4.5],
    ['midnight below', { users: 100, night: 19 }, 'NEW BOSS', 4.5],
    ['midnight at', { users: 100, night: 20, tokens: 5e9 }, 'MIDNIGHT BOSS', 4.5],
    ['whale below', { tokens: 5e9 - 1 }, 'NEW BOSS', 4.5],
    ['whale at', { tokens: 5e9, users: 20, yelling: 1 }, 'TOKEN WHALE', 4.5],
    ['caps below', { users: 21, yelling: 1 }, 'NEW BOSS', 4.5],
    ['caps at', { users: 20, yelling: 1, words: 3000 }, 'CAPS LOCK', 4.5],
    ['novelist below', { users: 2, words: 299 }, 'NEW BOSS', 4.5],
    ['novelist at', { users: 2, words: 300, replies: 120 }, 'THE NOVELIST', 4.5],
    ['ghost below', { users: 2, replies: 119 }, 'NEW BOSS', 4.5],
    ['ghost at', { users: 2, replies: 120 }, 'GHOST BOSS', 4.5],
    ['night stars below', { users: 100, night: 24 }, 'MIDNIGHT BOSS', 4.5],
    ['night stars at', { users: 100, night: 25 }, 'MIDNIGHT BOSS', 3.5],
    ['abort stars below', { aborted: 50, replies: 1001 }, 'KILL SWITCH', 4.5],
    ['abort stars at', { aborted: 50, replies: 1000 }, 'KILL SWITCH', 3.5],
    ['both star deductions', { aborted: 5, replies: 100, users: 100, night: 25 }, 'MIDNIGHT BOSS', 2.5],
  ];
  for (const [i, [label, input, type, stars]] of cases.entries()) {
    writeFileSync(orcaFile, JSON.stringify({ aggregates: { totalAgentsSpawned: input.agents ?? 0 } }));
    const data = readDb(statsDb(join(root, `stats-${i}.db`), input), { orcaFile });
    assert.equal(data.type, type, label);
    assert.equal(data.stars, stars, label);
    assert.equal(data.orca, Boolean(input.agents), label);
    if (input.agents) assert.equal(data.agents, input.agents, label);
  }
});

test('very large numbers keep all review text within 42 characters', t => {
  const root = workspace(t);
  const orcaFile = join(root, 'orca-stats.json');
  const big = 9_000_000_000_000_000;
  const db = statsDb(join(root, 'large.db'), { replies: 100, users: 1, aborted: 5, tokens: big, words: big });
  for (const [agents, perOrca] of [[20_000, 1], [20_001, 10], [200_000, 10], [200_001, 100], [big, 1e12]]) {
    writeFileSync(orcaFile, JSON.stringify({ aggregates: { totalAgentsSpawned: agents } }));
    const data = readDb(db, { orcaFile });
    assert.equal(data.lines.length, 4);
    for (const pair of data.lines) {
      assert.equal(pair.length, 2);
      for (const line of pair) assert.ok(line.length > 0 && line.length <= 42, 'review line exceeds 42 characters');
    }
    assert.match(data.lines[1][0], /^Trusts the team\./);
    assert.match(data.lines[2][0], /^Big day once\./);
    assert.match(data.lines[3][0], /^Writes detailed briefs\./);
    assert.equal(data.perOrca, perOrca);
    assert.ok(data.tokens / data.perDot >= 3000 && data.tokens / data.perDot <= 60000);
  }
});

test('invalid data, broken databases and unreadable portraits do not expose paths or file text', t => {
  const root = workspace(t);
  const db = oldDb(join(root, 'good.db'));
  const badJson = join(root, 'private-override.json');
  const brokenDb = join(root, 'private-stats.db');
  const badPic = join(root, 'private-portrait.png');
  const content = 'fixture-only-secret-error-text-8cdf';
  mkdirSync(badPic);
  writeFileSync(badJson, content);
  writeFileSync(brokenDb, content);
  const secrets = [root, content, 'private-override.json', 'private-stats.db', 'private-portrait.png'];
  failed(runCli('--no-open', '--db', db, '--data', badJson), 'Give --data a readable JSON object.', secrets);
  failed(runCli('--json', '--db', brokenDb), EMPTY, secrets);
  assert.throws(() => readDb(brokenDb), { message: EMPTY });
  failed(runCli('--no-open', '--db', db, '--pic', badPic), 'Give --pic a readable PNG, JPG or WebP file.', secrets);
  failed(runCli('--no-open', '--db', db, '--pic', join(badPic, 'missing.png')), 'Give --pic a readable PNG, JPG or WebP file.', secrets);
});

test('data overrides replace only known fields', t => {
  const root = workspace(t);
  const db = oldDb(join(root, 'old.db'));
  const override = join(root, 'own-lines.json');
  const lines = Array.from({ length: 4 }, () => ['My good line.', 'My bad line.']);
  writeFileSync(override, `\uFEFF${JSON.stringify({ lines, stars: 4, title: 'Ignored' })}`);
  const result = runCli('--json', '--db', db, '--orca', `${db}.no-orca`, '--data', override);
  assert.equal(result.status, 0);
  assert.deepEqual(JSON.parse(result.stdout), { ...readDb(db), lines, stars: 4 });
});
