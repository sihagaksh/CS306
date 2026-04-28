/**
 * ui.js
 * Wires together the automaton engine, parser, and graph visualization.
 * Manages all DOM interactions and the step-by-step simulation UI.
 */

import { StepAutomaton, tokenLabel } from './automaton.js';
import { parseInput, validateTokens } from './parser.js';
import { initGraph, renderGraph, highlightStates } from './graph.js';

// ── Default example automaton (from SRS §12 & §15) ───────────────────────────
const DEFAULT_JSON = {
  alphabet: ['a', 'b', 'c', 'd'],
  states: [
    { id: 'q0', isStart: true,  isAccepting: false },
    { id: 'q1', isStart: false, isAccepting: false },
    { id: 'q2', isStart: false, isAccepting: false },
    { id: 'q3', isStart: false, isAccepting: true  }
  ],
  sequentialTransitions: [
    { from: 'q0', symbol: 'a', to: ['q1'] },
    { from: 'q2', symbol: 'd', to: ['q3'] }
  ],
  stepTransitions: [
    {
      from: 'q1',
      step: [{ symbol: 'b', count: 1 }, { symbol: 'c', count: 1 }],
      to: ['q2']
    }
  ]
};

// ─── State ─────────────────────────────────────────────────────────────────────
let automaton   = new StepAutomaton();
let simTokens   = [];
let simPos      = -1;  // -1 = before start
let simTrace    = [];
let graphReady  = false;
let playInterval  = null;

// ─── DOM references ────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);

// ─── Init ──────────────────────────────────────────────────────────────────────
export function init () {
  // Load default example
  $('json-editor').value = JSON.stringify(DEFAULT_JSON, null, 2);
  loadAutomatonFromEditor();

  // Input
  $('input-text').value = 'a ⟨|b,c|⟩ d';

  // Buttons
  $('btn-load').addEventListener('click', loadAutomatonFromEditor);
  $('btn-parse-input').addEventListener('click', parseAndPrepare);
  $('btn-step-back').addEventListener('click', stepBack);
  $('btn-step-fwd').addEventListener('click', stepForward);
  $('btn-run-all').addEventListener('click', runAll);
  $('btn-reset-sim').addEventListener('click', resetSimulation);
  $('btn-play').addEventListener('click', togglePlay);
  $('btn-load-example').addEventListener('click', loadExample);
  $('btn-add-state').addEventListener('click', openAddStateModal);
  $('btn-add-trans').addEventListener('click', openAddTransModal);
  $('btn-copy-json').addEventListener('click', copyJSON);
  $('btn-download').addEventListener('click', downloadJSON);
  $('modal-close').addEventListener('click', closeModal);
  $('modal-overlay').addEventListener('click', e => { if (e.target === $('modal-overlay')) closeModal(); });

  // Graph container
  const graphEl = $('graph-container');
  initGraph(graphEl);
  graphReady = true;
  renderGraph(automaton, new Set());

  // Speed slider
  $('speed-slider').addEventListener('input', () => {
    if (playInterval) { togglePlay(); togglePlay(); }
  });
}

// ─── Automaton loading ─────────────────────────────────────────────────────────

function loadAutomatonFromEditor () {
  clearErrors();
  try {
    const raw = $('json-editor').value.trim();
    const obj = JSON.parse(raw);
    automaton = StepAutomaton.fromJSON(obj);
    showSuccess('Automaton loaded successfully.');
    updateAutomatonInfo();
    renderGraph(automaton, new Set());
    resetSimulation();
    syncTransitionTable();
  } catch (e) {
    showError('JSON Parse Error: ' + e.message);
  }
}

function loadExample () {
  $('json-editor').value = JSON.stringify(DEFAULT_JSON, null, 2);
  $('input-text').value  = 'a ⟨|b,c|⟩ d';
  loadAutomatonFromEditor();
}

function copyJSON () {
  navigator.clipboard.writeText($('json-editor').value).catch(() => {});
  showSuccess('Copied to clipboard.');
}

function downloadJSON () {
  const blob = new Blob([$('json-editor').value], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = 'automaton.json'; a.click();
  URL.revokeObjectURL(url);
}

// ─── Simulation ────────────────────────────────────────────────────────────────

function parseAndPrepare () {
  clearErrors();
  stopPlay();
  const txt = $('input-text').value;
  try {
    simTokens = parseInput(txt);
    if (simTokens.length === 0) { showError('Input is empty.'); return; }
    const errs = validateTokens(simTokens, automaton.alphabet);
    if (errs.length) { showError(errs.join('\n')); return; }

    automaton.initSimulation(simTokens);
    simTrace  = [automaton.simulationTrace[0]];
    simPos    = 0;

    renderTokenBar(simTokens, -1);
    renderTrace(simTrace);
    updateControls();
    highlightStates(automaton.currentStates);
    showSuccess(`Parsed ${simTokens.length} token(s). Press ▶ Step or ▶▶ Run All.`);
  } catch (e) {
    showError('Error: ' + e.message);
  }
}

function stepForward () {
  if (!simTokens.length) { showError('Parse an input first.'); return; }
  if (automaton.isFinished()) { showInfo('Simulation complete.'); return; }

  const entry = automaton.stepForward();
  if (entry) {
    simTrace = automaton.simulationTrace;
    simPos   = automaton.simPosition;
    renderTokenBar(simTokens, simPos);
    renderTrace(simTrace);
    highlightStates(automaton.currentStates);
    renderGraph(automaton, automaton.currentStates);
    checkAcceptance();
    updateControls();
  }
}

function stepBack () {
  // Re-run from start up to simPos-1
  if (simPos <= 0) return;
  stopPlay();
  const savedTokens = simTokens;
  automaton.initSimulation(savedTokens);
  const targetPos = simPos - 1;
  for (let i = 0; i < targetPos; i++) automaton.stepForward();
  simTrace = automaton.simulationTrace;
  simPos   = automaton.simPosition;
  renderTokenBar(simTokens, simPos - 1);
  renderTrace(simTrace);
  highlightStates(automaton.currentStates);
  renderGraph(automaton, automaton.currentStates);
  updateControls();
}

function runAll () {
  if (!simTokens.length) { showError('Parse an input first.'); return; }
  stopPlay();
  automaton.runAll();
  simTrace = automaton.simulationTrace;
  simPos   = automaton.simPosition;
  renderTokenBar(simTokens, simPos);
  renderTrace(simTrace);
  highlightStates(automaton.currentStates);
  renderGraph(automaton, automaton.currentStates);
  checkAcceptance();
  updateControls();
}

function resetSimulation () {
  stopPlay();
  simTokens = [];
  simTrace  = [];
  simPos    = -1;
  $('trace-list').innerHTML = '<li class="trace-empty">No simulation running.</li>';
  $('token-bar').innerHTML  = '';
  $('acceptance-badge').className = 'badge badge-neutral';
  $('acceptance-badge').textContent = '—';
  updateControls();
  if (graphReady) renderGraph(automaton, new Set());
}

function togglePlay () {
  if (playInterval) { stopPlay(); return; }
  const ms = 1600 - Number($('speed-slider').value) * 150; // 100ms–1600ms
  $('btn-play').textContent = '⏸ Pause';
  $('btn-play').classList.add('playing');
  playInterval = setInterval(() => {
    if (automaton.isFinished()) { stopPlay(); return; }
    stepForward();
  }, ms);
}

function stopPlay () {
  if (playInterval) { clearInterval(playInterval); playInterval = null; }
  $('btn-play').textContent = '▶ Play';
  $('btn-play').classList.remove('playing');
}

function checkAcceptance () {
  if (!automaton.isFinished()) return;
  const accepted = automaton.isAcceptedNow();
  const badge    = $('acceptance-badge');
  badge.className  = `badge ${accepted ? 'badge-accept' : 'badge-reject'}`;
  badge.textContent = accepted ? '✓ ACCEPTED' : '✗ REJECTED';
}

function updateControls () {
  const hasSim   = simTokens.length > 0;
  const done     = automaton.isFinished();
  $('btn-step-back').disabled = !hasSim || simPos <= 0;
  $('btn-step-fwd').disabled  = !hasSim || done;
  $('btn-run-all').disabled   = !hasSim || done;
  $('btn-play').disabled      = !hasSim || done;
  $('btn-reset-sim').disabled = !hasSim;
}

// ─── Rendering helpers ─────────────────────────────────────────────────────────

function renderTokenBar (tokens, activeIdx) {
  const bar = $('token-bar');
  bar.innerHTML = tokens.map((t, i) => {
    const cls  = i === activeIdx ? 'token token-active' :
                 i  < activeIdx ? 'token token-done'   : 'token';
    const label = tokenLabel(t);
    const badge = t.type === 'step' ? ' <span class="token-type-badge">step</span>' :
                  t.type === 'empty'? ' <span class="token-type-badge">ε</span>' : '';
    return `<span class="${cls}">${escHtml(label)}${badge}</span>`;
  }).join('<span class="token-sep">→</span>');
}

function renderTrace (trace) {
  const list = $('trace-list');
  list.innerHTML = '';
  for (const entry of trace) {
    const li = document.createElement('li');
    li.className = 'trace-item';
    const isLast = entry === trace[trace.length - 1];
    if (isLast) li.classList.add('trace-item-current');
    const beforeStr = [...entry.before].join(', ') || '∅';
    const afterStr  = [...entry.after ].join(', ') || '∅';
    li.innerHTML = `
      <div class="trace-header">
        <span class="trace-step-num">Step ${entry.step}</span>
        <span class="trace-token">${escHtml(entry.label)}</span>
      </div>
      <div class="trace-states">
        <span class="trace-before">{${escHtml(beforeStr)}}</span>
        <span class="trace-arrow">→</span>
        <span class="trace-after">{${escHtml(afterStr)}}</span>
      </div>
      ${entry.transitions.map(tx => `
        <div class="trace-tx">
          <span class="tx-from">${escHtml(tx.from)}</span>
          <span class="tx-label">${escHtml(tokenLabel(tx.token))}</span>
          <span class="tx-arrow">→</span>
          <span class="tx-to">{${[...tx.targets].join(', ') || '∅'}}</span>
          <span class="tx-type tx-type-${tx.type}">${tx.type}</span>
        </div>`).join('')}
    `;
    list.appendChild(li);
  }
  list.scrollTop = list.scrollHeight;
}

function syncTransitionTable () {
  const tbody = $('trans-table-body');
  tbody.innerHTML = '';
  for (const [key, targets] of automaton.delta) {
    const [from, symbol] = key.split('::');
    const tr = document.createElement('tr');
    tr.innerHTML = `<td class="ta-from">${escHtml(from)}</td>
      <td><span class="badge badge-seq">seq</span></td>
      <td class="ta-label">${escHtml(symbol)}</td>
      <td class="ta-to">${[...targets].join(', ')}</td>`;
    tbody.appendChild(tr);
  }
  for (const g of automaton.gamma) {
    const inner = g.step.map(({ symbol, count }) =>
      count > 1 ? `${symbol}×${count}` : symbol
    ).join(', ');
    const tr = document.createElement('tr');
    tr.innerHTML = `<td class="ta-from">${escHtml(g.from)}</td>
      <td><span class="badge badge-step">step</span></td>
      <td class="ta-label">⟨|${escHtml(inner)}|⟩</td>
      <td class="ta-to">${g.to.join(', ')}</td>`;
    tbody.appendChild(tr);
  }
}

function updateAutomatonInfo () {
  const stateCount = automaton.states.size;
  const startStates = [...automaton.states.values()].filter(s => s.isStart).map(s => s.id);
  const acceptStates = [...automaton.states.values()].filter(s => s.isAccepting).map(s => s.id);
  const seqCount  = automaton.delta.size;
  const stepCount = automaton.gamma.length;

  $('info-states').textContent = stateCount;
  $('info-start').textContent   = startStates.join(', ') || '—';
  $('info-accept').textContent  = acceptStates.join(', ') || '—';
  $('info-seq').textContent     = seqCount;
  $('info-step').textContent    = stepCount;
  $('info-alpha').textContent   = automaton.alphabet.join(', ') || '—';
}

// ─── Modal for adding states / transitions ─────────────────────────────────────

function openAddStateModal () {
  $('modal-title').textContent  = 'Add State';
  $('modal-body').innerHTML     = `
    <label>State ID <input id="m-state-id" class="modal-input" placeholder="q4"></label>
    <label><input type="checkbox" id="m-is-start"> Start State</label>
    <label><input type="checkbox" id="m-is-accept"> Accepting State</label>
    <button class="btn btn-primary" id="m-submit">Add</button>`;
  openModal();
  $('m-submit').addEventListener('click', () => {
    const id = $('m-state-id').value.trim();
    if (!id) return;
    try {
      automaton.addState(id, $('m-is-start').checked, $('m-is-accept').checked);
      const js = automaton.toJSON();
      $('json-editor').value = JSON.stringify(js, null, 2);
      renderGraph(automaton, new Set());
      updateAutomatonInfo();
      syncTransitionTable();
      closeModal();
      showSuccess(`State '${id}' added.`);
    } catch (e) { showError(e.message); }
  });
}

function openAddTransModal () {
  const stateIds = [...automaton.states.keys()];
  const opts = stateIds.map(id => `<option value="${id}">${id}</option>`).join('');
  $('modal-title').textContent = 'Add Transition';
  $('modal-body').innerHTML = `
    <label>From <select id="m-from" class="modal-input">${opts}</select></label>
    <label>Type
      <select id="m-type" class="modal-input">
        <option value="seq">Sequential (symbol)</option>
        <option value="step">Step (multiset)</option>
      </select>
    </label>
    <label>Label <input id="m-label" class="modal-input" placeholder="a  OR  b,c  for step"></label>
    <label>To (comma-separated) <input id="m-to" class="modal-input" placeholder="q1,q2"></label>
    <button class="btn btn-primary" id="m-submit">Add</button>`;
  openModal();
  $('m-submit').addEventListener('click', () => {
    const from  = $('m-from').value;
    const type  = $('m-type').value;
    const label = $('m-label').value.trim();
    const toArr = $('m-to').value.split(',').map(s => s.trim()).filter(Boolean);
    if (!label || !toArr.length) { showError('Fill all fields.'); return; }
    try {
      if (type === 'seq') {
        automaton.addSequentialTransition(from, label, toArr);
      } else {
        const step = label.split(',').map(s => s.trim()).filter(Boolean)
          .reduce((acc, sym) => {
            const ex = acc.find(e => e.symbol === sym);
            if (ex) ex.count++; else acc.push({ symbol: sym, count: 1 });
            return acc;
          }, []);
        automaton.addStepTransition(from, step, toArr);
      }
      const js = automaton.toJSON();
      $('json-editor').value = JSON.stringify(js, null, 2);
      renderGraph(automaton, new Set());
      syncTransitionTable();
      closeModal();
      showSuccess('Transition added.');
    } catch (e) { showError(e.message); }
  });
}

function openModal  () { $('modal-overlay').classList.add('visible'); }
function closeModal () { $('modal-overlay').classList.remove('visible'); }

// ─── Toast / message helpers ───────────────────────────────────────────────────
function showError   (msg) { showToast(msg, 'error'); }
function showSuccess (msg) { showToast(msg, 'success'); }
function showInfo    (msg) { showToast(msg, 'info'); }
function clearErrors ()    {}

function showToast (msg, type = 'info') {
  const container = $('toast-container');
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  container.appendChild(el);
  requestAnimationFrame(() => el.classList.add('toast-visible'));
  setTimeout(() => {
    el.classList.remove('toast-visible');
    setTimeout(() => el.remove(), 400);
  }, 3500);
}

function escHtml (str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
