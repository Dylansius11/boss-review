#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { closeSync, createReadStream, openSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const VALUE = new Map([['--handle', 'handle'], ['--pic', 'pic'], ['--data', 'data'], ['--db', 'db'], ['--orca', 'orcaFile']]);
const SWITCH = new Set(['--json', '--no-open', '--help']);
const TYPES = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.ttf': 'font/ttf', '.aac': 'audio/aac', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json',
}));
const HELP = `Usage: boss-review [options]
  --handle name   Show your handle
  --pic file      Use a PNG, JPG or WebP portrait
  --data file     Override stats with a JSON object
  --db file       Read a different OMP stats database
  --orca file     Read a different Orca stats file
  --json          Print the film data and exit
  --no-open       Start without opening the browser
  --help          Show this help`;

class CliError extends Error {}

function options(args) {
  const opts = {};
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    const key = VALUE.get(flag);
    if (key) {
      const value = args[++i];
      if (value === undefined || value.startsWith('--')) throw new CliError(`Give ${flag} a value.`);
      opts[key] = value;
    } else if (SWITCH.has(flag)) {
      opts[flag] = true;
    } else {
      throw new CliError('Unknown option; run with --help for usage.');
    }
  }
  return opts;
}

function override(data, path) {
  try {
    const changes = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new Error();
    for (const key of Object.keys(data)) {
      if (Object.hasOwn(changes, key)) data[key] = changes[key];
    }
  } catch {
    throw new CliError('Give --data a readable JSON object.');
  }
}

function picture(path) {
  const ext = extname(path).toLowerCase();
  try {
    if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext) || !statSync(path).isFile()) throw new Error();
    closeSync(openSync(path, 'r'));
    return { path, type: TYPES.get(ext), private: true };
  } catch {
    throw new CliError('Give --pic a readable PNG, JPG or WebP file.');
  }
}

function staticFiles(root) {
  const files = new Map();
  function visit(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) visit(path);
      if (!entry.isFile()) continue;
      const name = '/' + relative(root, path).split(/[\\/]/).map(encodeURIComponent).join('/');
      const type = TYPES.get(extname(path).toLowerCase()) ?? 'application/octet-stream';
      files.set(name, { path, type });
    }
  }
  visit(root);
  if (files.has('/index.html')) files.set('/', files.get('/index.html'));
  return files;
}

function openBrowser(url) {
  const [app, ...args] = process.platform === 'win32'
    ? [join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'rundll32.exe'), 'url.dll,FileProtocolHandler', url]
    : process.platform === 'darwin' ? ['/usr/bin/open', url] : ['xdg-open', url];
  const child = spawn(app, args, { detached: true, stdio: 'ignore', windowsHide: true });
  child.on('error', () => {});
  child.unref();
}

function listen(files, json, announce) {
  let local, name;
  const server = createServer((req, res) => {
    res.setHeader('x-content-type-options', 'nosniff');
    const end = code => res.writeHead(code).end();
    const host = req.headers.host;
    if ((host !== local && host !== name) || req.headersDistinct.host?.length !== 1) return end(403);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('allow', 'GET, HEAD');
      return end(405);
    }
    const route = req.url.split('?', 1)[0];
    if (route === '/data.json') {
      res.setHeader('cache-control', 'no-store');
      res.setHeader('cross-origin-resource-policy', 'same-origin');
      res.setHeader('content-type', TYPES.get('.json'));
      res.setHeader('content-length', Buffer.byteLength(json));
      return res.end(req.method === 'HEAD' ? undefined : json);
    }
    const file = files.get(route);
    if (!file) return end(404);
    if (file.private) {
      res.setHeader('cache-control', 'no-store');
      res.setHeader('cross-origin-resource-policy', 'same-origin');
    }
    const stream = createReadStream(file.path);
    res.once('close', () => stream.destroy());
    stream.once('error', () => res.headersSent ? res.destroy() : end(404));
    stream.once('open', () => {
      res.writeHead(200, { 'content-type': file.type });
      if (req.method === 'HEAD') res.end();
      else stream.pipe(res);
    });
  });
  server.on('error', () => fail('Could not start the local server.'));
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    local = `127.0.0.1:${port}`;
    name = `localhost:${port}`;
    announce(`http://${local}`);
  });
}

function fail(text) {
  console.error(text);
  process.exitCode = 1;
}

async function main() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 13)) throw new CliError('Boss Review needs Node.js 22.13 or newer.');
  const opts = options(process.argv.slice(2));
  if (opts['--help']) return console.log(HELP);
  const portrait = opts.pic === undefined ? undefined : picture(opts.pic);
  const { EMPTY, readReport } = await import('./read.js');
  if (!opts['--json']) console.log('Asking your agents about you...');
  let report;
  try {
    report = readReport(opts);
  } catch {
    throw new CliError(EMPTY);
  }
  const { data, stale } = report;
  if (opts.data !== undefined) override(data, opts.data);
  if (opts['--json']) return console.log(JSON.stringify(data, null, 2));
  const files = staticFiles(fileURLToPath(new URL('./web/', import.meta.url)));
  for (const route of ['/pic', '/data.json']) files.delete(route);
  if (portrait) files.set('/pic', portrait);
  listen(files, JSON.stringify(data), url => {
    const type = typeof data.type === 'string' ? data.type.replace(/\s+/g, ' ').trim().slice(0, 50) : 'BOSS REVIEW';
    console.log(`${type} (${Number.isFinite(data.stars) ? data.stars : '?'} stars)`);
    console.log(url);
    console.log('Nothing leaves this computer.');
    console.log('Ctrl+C to stop.');
    if (stale) console.log(`Your OMP numbers are from ${stale}. Run "omp stats" first for fresh ones.`);
    if (!opts['--no-open']) openBrowser(url);
  });
}

main().catch(error => fail(error instanceof CliError ? error.message : 'Boss Review could not start.'));
