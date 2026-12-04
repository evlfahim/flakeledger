interface Verdict { testName: string; className?: string; failRate: number; retryPassRate: number; currentStreak: number; totalRuns: number; score: number; action: 'quarantine'|'fix'|'ok'; reason: string; }
interface QuarantineEntry { testName: string; className?: string; quarantinedAt: string; reason: string; consecutivePasses: number; autoReleaseAfter: number; releasedAt?: string; }
interface Run { id: number; source: string; suite: string | null; startedAt: string; finishedAt: string | null; }
interface HistoryEntry { name: string; className?: string; status: string; durationMs?: number; message?: string; }
interface Data { summary: { total: number; flaky: number; quarantined: number; runs: number; clean: boolean }; verdicts: Verdict[]; quarantine: QuarantineEntry[]; runs: Run[]; }

type SortKey = 'score' | 'failRate' | 'totalRuns' | 'name';
let sortKey: SortKey = 'score';
let expanded = new Set<string>();

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

async function api(path: string, opts?: RequestInit) {
  const r = await fetch(path, opts);
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

function fmtPct(n: number) { return (n * 100).toFixed(0) + '%'; }
function fmtTime(iso: string) { try { return new Date(iso).toLocaleString(); } catch { return iso; } }
function key(v: { testName: string; className?: string }) { return `${v.className ?? ''}::${v.testName}`; }

function renderSummary(d: Data) {
  const s = d.summary;
  $('summary').innerHTML = [
    ['Total tests', s.total], ['Flaky', s.flaky], ['Quarantined', s.quarantined], ['Runs', s.runs],
  ].map(([l, n]) => `<div class="card"><div class="n">${n}</div><div class="l">${l}</div></div>`).join('');
}

function sortVerdicts(v: Verdict[]): Verdict[] {
  const arr = [...v];
  arr.sort((a, b) => {
    if (sortKey === 'name') return a.testName.localeCompare(b.testName);
    return (b[sortKey] as number) - (a[sortKey] as number);
  });
  return arr;
}

function renderSortControls() {
  const el = $('sort-controls');
  const opts: Array<[SortKey, string]> = [['score', 'Score'], ['failRate', 'Fail rate'], ['totalRuns', 'Runs'], ['name', 'Name']];
  el.innerHTML = opts.map(([k, l]) => `<button class="${sortKey === k ? 'active' : ''}" data-sort="${k}">${l}</button>`).join('');
  el.querySelectorAll<HTMLButtonElement>('button[data-sort]').forEach((b) => b.addEventListener('click', () => { sortKey = b.dataset.sort as SortKey; load(); }));
}

async function renderVerdicts(d: Data) {
  const el = $('verdicts');
  const flaky = sortVerdicts(d.verdicts.filter((v) => v.action !== 'ok'));
  if (flaky.length === 0) { el.innerHTML = '<div class="empty">No flaky tests.</div>'; return; }
  el.innerHTML = `<table><thead><tr><th>Test</th><th>Action</th><th>Score</th><th>Fail rate</th><th>Retry-pass</th><th>Streak</th><th>Runs</th><th></th></tr></thead><tbody>` +
    flaky.map((v) => `<tr data-key="${escapeAttr(key(v))}">
      <td><strong>${escapeHtml(v.testName)}</strong>${v.className ? `<div class="muted">${escapeHtml(v.className)}</div>` : ''}<div class="muted">${escapeHtml(v.reason)}</div></td>
      <td><span class="badge ${v.action}">${v.action}</span></td>
      <td class="score">${v.score.toFixed(2)}</td>
      <td>${fmtPct(v.failRate)}</td>
      <td>${fmtPct(v.retryPassRate)}</td>
      <td>${v.currentStreak > 0 ? '+' : ''}${v.currentStreak}</td>
      <td>${v.totalRuns}</td>
      <td class="actions">
        <button class="primary" data-q="${escapeAttr(v.testName)}" data-c="${escapeAttr(v.className ?? '')}" data-a="${v.action}">${v.action === 'quarantine' ? 'Quarantine' : 'Fix'}</button>
        <button class="ghost" data-h="${escapeAttr(v.testName)}" data-c="${escapeAttr(v.className ?? '')}">History</button>
      </td>
    </tr><tr class="detail" data-detail="${escapeAttr(key(v))}" style="display:none"><td colspan="8"><div class="history" data-history="${escapeAttr(key(v))}">Loading…</div></td></tr>`).join('') + '</tbody></table>';

  el.querySelectorAll<HTMLButtonElement>('button[data-q]').forEach((b) => b.addEventListener('click', async () => {
    await api('/api/quarantine', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ testName: b.dataset.q, className: b.dataset.c || undefined, reason: 'quarantined from dashboard' }) });
    load();
  }));
  el.querySelectorAll<HTMLButtonElement>('button[data-h]').forEach((b) => b.addEventListener('click', async () => {
    const k = key({ testName: b.dataset.h!, className: b.dataset.c || undefined });
    const detail = el.querySelector<HTMLTableRowElement>(`tr.detail[data-detail="${CSS.escape(k)}"]`);
    const historyEl = detail?.querySelector<HTMLElement>('.history');
    if (!detail || !historyEl) return;
    if (detail.style.display !== 'none') { detail.style.display = 'none'; expanded.delete(k); return; }
    detail.style.display = '';
    expanded.add(k);
    historyEl.textContent = 'Loading…';
    try {
      const qs = new URLSearchParams({ testName: b.dataset.h! });
      if (b.dataset.c) qs.set('className', b.dataset.c);
      const data = await api(`/api/history?${qs}`) as { history: HistoryEntry[] };
      if (data.history.length === 0) { historyEl.innerHTML = '<div class="muted">No history.</div>'; return; }
      historyEl.innerHTML = '<table class="mini"><thead><tr><th>Status</th><th>Duration</th><th>Message</th></tr></thead><tbody>' +
        data.history.slice().reverse().map((h) => `<tr><td><span class="badge ${h.status === 'pass' ? 'ok' : h.status === 'fail' || h.status === 'error' ? 'fix' : 'quarantine'}">${escapeHtml(h.status)}</span></td><td>${h.durationMs != null ? h.durationMs.toFixed(0) + 'ms' : '—'}</td><td class="muted">${escapeHtml(h.message ?? '')}</td></tr>`).join('') + '</tbody></table>';
    } catch (e: any) { historyEl.innerHTML = `<div class="muted">Error: ${escapeHtml(e.message)}</div>`; }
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
    renderSummary(d); renderSortControls(); await renderVerdicts(d); renderQuarantine(d); renderRuns(d);
  } catch (e: any) {
    $('verdicts').innerHTML = `<div class="empty">Error: ${escapeHtml(e.message)}</div>`;
  }
}

$('refresh').addEventListener('click', load);
load();
setInterval(load, 15000);
