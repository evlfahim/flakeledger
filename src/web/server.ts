#!/usr/bin/env node
import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ledger } from '../core/index.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const WEB_ROOT = join(__dirname, '..', '..', 'dist', 'web');
const DEV_ROOT = join(__dirname);
const root = existsSync(WEB_ROOT) ? WEB_ROOT : DEV_ROOT;
const port = Number(process.env.PORT ?? 4173);

function argValue(flag: string): string | undefined {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === flag && argv[i + 1]) return argv[i + 1];
    if (argv[i].startsWith(flag + '=')) return argv[i].slice(flag.length + 1);
  }
  return undefined;
}
const dbPath = argValue('--db') ?? process.env.FLAKELEDGER_DB ?? 'flakeledger.db';

const MIME: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
};

function send(res: ServerResponse, status: number, body: string, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*' });
  res.end(body);
}

function readBody(req: IncomingMessage): Promise<any> {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { resolve({}); } });
  });
}

function dataPayload() {
  const ledger = new Ledger({ path: dbPath });
  try {
    ledger.syncAllQuarantine();
    const verdicts = ledger.getAllVerdicts();
    const quarantine = ledger.getQuarantine(false);
    const runs = ledger.getRuns();
    const flaky = verdicts.filter((v) => v.action !== 'ok');
    return {
      summary: {
        total: verdicts.length,
        flaky: flaky.length,
        quarantined: quarantine.length,
        runs: runs.length,
        clean: flaky.length === 0,
      },
      verdicts: verdicts.sort((a, b) => b.score - a.score),
      quarantine,
      runs: runs.slice(-20).reverse(),
    };
  } finally {
    ledger.close();
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  const path = url.pathname;

  if (path === '/api/data' && req.method === 'GET') {
    try { send(res, 200, JSON.stringify(dataPayload())); }
    catch (e: any) { send(res, 500, JSON.stringify({ error: e.message })); }
    return;
  }
  if (path === '/api/history' && req.method === 'GET') {
    const testName = url.searchParams.get('testName');
    const className = url.searchParams.get('className') ?? undefined;
    if (!testName) return send(res, 400, JSON.stringify({ error: 'testName required' }));
    const ledger = new Ledger({ path: dbPath });
    try {
      const history = ledger.getHistory(testName, className).slice(-50);
      send(res, 200, JSON.stringify({ history }));
    } finally { ledger.close(); }
    return;
  }
  if (path === '/api/quarantine' && req.method === 'POST') {
    const body = await readBody(req);
    if (!body.testName) return send(res, 400, JSON.stringify({ error: 'testName required' }));
    const ledger = new Ledger({ path: dbPath });
    try {
      ledger.quarantineTest(body.testName, body.className, body.reason ?? 'quarantined from dashboard', body.autoReleaseAfter ?? 3);
      send(res, 200, JSON.stringify({ ok: true }));
    } finally { ledger.close(); }
    return;
  }
  if (path === '/api/release' && req.method === 'POST') {
    const body = await readBody(req);
    if (!body.testName) return send(res, 400, JSON.stringify({ error: 'testName required' }));
    const ledger = new Ledger({ path: dbPath });
    try {
      const released = ledger.releaseTest(body.testName, body.className);
      send(res, 200, JSON.stringify({ ok: true, released }));
    } finally { ledger.close(); }
    return;
  }
  if (path === '/api/sync' && req.method === 'POST') {
    const ledger = new Ledger({ path: dbPath });
    try {
      const out = ledger.syncAllQuarantine();
      send(res, 200, JSON.stringify({ ok: true, synced: out.length }));
    } finally { ledger.close(); }
    return;
  }

  // static
  let file = path === '/' ? '/index.html' : path;
  const full = normalize(join(root, file));
  if (!full.startsWith(root) || !existsSync(full) || statSync(full).isDirectory()) {
    return send(res, 404, 'Not found', 'text/plain');
  }
  const type = MIME[extname(full)] ?? 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type });
  res.end(readFileSync(full));
});

server.listen(port, () => {
  console.log(`FlakeLedger dashboard on http://localhost:${port} (db: ${dbPath})`);
});
