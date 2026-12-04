interface Verdict { testName: string; className?: string; failRate: number; retryPassRate: number; currentStreak: number; totalRuns: number; score: number; action: 'quarantine'|'fix'|'ok'; reason: string; }
interface QuarantineEntry { testName: string; className?: string; quarantinedAt: string; reason: string; consecutivePasses: number; autoReleaseAfter: number; releasedAt?: string; }
interface Run { id: number; source: string; suite: string | null; startedAt: string; finishedAt: string | null; }
interface Data { summary: { total: number; flaky: number; quarantined: number; runs: number; clean: boolean }; verdicts: Verdict[]; quarantine: QuarantineEntry[]; runs: Run[]; }

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

async function api(path: string, opts?: RequestInit) {
  const r = await fetch(path, opts);
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

function fmtPct(n: number) { return (n * 100).toFixed(0) + '%'; }
function fmtTime(iso: string) { try { return new Date(iso).toLocaleString(); } catch { return iso; } }

function renderSummary(d: Data) {
  const s = d.summary;
  $('summary').innerHTML = [
    ['Total tests', s.total], ['Flaky', s.flaky], ['Quarantined', s.quarantined], ['Runs', s.runs],
  ].map(([l, n]) => `<div class="card"><div class="n">${n}</div><div class="l">${l}</div></div>`).join('');
}

function renderVerdicts(d: Data) {
  const el = $('verdicts');
  const flaky = d.verdicts.filter((v) => v.action !== 'ok');
  if (flaky.length === 0) { el.innerHTML = '<div class="empty">No flaky tests.</div>'; return; }
  el.innerHTML = `<table><thead><tr><th>Test</th><th>Action</th><th>Score</th><th>Fail rate</th><th>Retry-pass</th><th>Streak</th><th>Runs</th><th></th></tr></thead><tbody>` +
    flaky.map((v) => `<tr>
      <td><strong>${escapeHtml(v.testName)}</strong>${v.className ? `<div class="muted">${escapeHtml(v.className)}</div>` : ''}<div class="muted">${escapeHtml(v.reason)}</div></td>
      <td><span class="badge ${v.action}">${v.action}</span></td>
      <td class="score">${v.score.toFixed(2)}</td>
      <td>${fmtPct(v.failRate)}</td>
      <td>${fmtPct(v.retryPassRate)}</td>
      <td>${v.currentStreak > 0 ? '+' : ''}${v.currentStreak}</td>
      <td>${v.totalRuns}</td>
      <td class="actions">
        ${v.action !== 'ok' ? `<button class="primary" data-q="${escapeAttr(v.testName)}" data-c="${escapeAttr(v.className ?? '')}">Quarantine</button>` : ''}
      </td>
    </tr>`).join('') + '</tbody></table>';
  el.querySelectorAll<HTMLButtonElement>('button[data-q]').forEach((b) => b.addEventListener('click', async () => {
    await api('/api/quarantine', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ testName: b.dataset.q, className: b.dataset.c || undefined, reason: 'quarantined from dashboard' }) });
    load();
  }));
}

function renderQuarantine(d: Data) {
  $('q-count').textContent = d.quarantine.length ? `(${d.quarantine.length})` : '';
  const el = $('quarantine');
  if (d.quarantine.length === 0) { el.innerHTML = '<div class="empty">No quarantined tests.</div>'; return; }
  el.innerHTML = `<table><thead><tr><th>Test</th><th>Reason</th><th>Progress</th><th>Quarantined</th><th></th></tr></thead><tbody>` +
    d.quarantine.map((q) => `<tr>
      <td><strong>${escapeHtml(q.testName)}</strong>${q.className ? `<div class="muted">${escapeHtml(q.className)}</div>` : ''}</td>
      <td class="muted">${escapeHtml(q.reason)}</td>
      <td>${q.consecutivePasses}/${q.autoReleaseAfter}</td>
      <td class="muted">${fmtTime(q.quarantinedAt)}</td>
      <td><button class="danger" data-r="${escapeAttr(q.testName)}" data-c="${escapeAttr(q.className ?? '')}">Release</button></td>
    </tr>`).join('') + '</tbody></table>';
  el.querySelectorAll<HTMLButtonElement>('button[data-r]').forEach((b) => b.addEventListener('click', async () => {
    await api('/api/release', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ testName: b.dataset.r, className: b.dataset.c || undefined }) });
    load();
  }));
}

function renderRuns(d: Data) {
  const el = $('runs');
  if (d.runs.length === 0) { el.innerHTML = '<div class="empty">No runs yet.</div>'; return; }
  el.innerHTML = `<table><thead><tr><th>#</th><th>Source</th><th>Suite</th><th>Started</th></tr></thead><tbody>` +
    d.runs.map((r) => `<tr><td>${r.id}</td><td>${escapeHtml(r.source)}</td><td>${escapeHtml(r.suite ?? '—')}</td><td class="muted">${fmtTime(r.startedAt)}</td></tr>`).join('') + '</tbody></table>';
}

function escapeHtml(s: string) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)); }
function escapeAttr(s: string) { return escapeHtml(s); }

async function load() {
  try {
    const d = await api('/api/data') as Data;
    renderSummary(d); renderVerdicts(d); renderQuarantine(d); renderRuns(d);
  } catch (e: any) {
    $('verdicts').innerHTML = `<div class="empty">Error: ${escapeHtml(e.message)}</div>`;
  }
}

$('refresh').addEventListener('click', load);
load();
setInterval(load, 15000);
