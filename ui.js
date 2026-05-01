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
  alphabet: ['a', 'b', 'c', 'd', 'e', 'f'],
  states: [
    { id: 'q0', isStart: true,  isAccepting: false },
    { id: 'q1', isStart: false, isAccepting: false },
    { id: 'q2', isStart: false, isAccepting: false },
    { id: 'q3', isStart: false, isAccepting: false },
    { id: 'q4', isStart: false, isAccepting: false },
    { id: 'q5', isStart: false, isAccepting: false },
    { id: 'q6', isStart: false, isAccepting: true  }
  ],
  sequentialTransitions: [
    { from: 'q0', symbol: 'a', to: ['q1'] },
    { from: 'q1', symbol: 'b', to: ['q2', 'q3'] },
    { from: 'q2', symbol: 'd', to: ['q5'] },
    { from: 'q3', symbol: 'c', to: ['q4'] },
    { from: 'q4', symbol: 'e', to: ['q5'] },
    { from: 'q5', symbol: 'f', to: ['q6'] }
  ],
  stepTransitions: [
    {
      from: 'q1',
      step: [{ symbol: 'b', count: 1 }, { symbol: 'c', count: 1 }],
      to: ['q4']
    },
    {
      from: 'q2',
      step: [{ symbol: 'd', count: 2 }],
      to: ['q5']
    },
    {
      from: 'q4',
      step: [{ symbol: 'e', count: 1 }, { symbol: 'f', count: 1 }],
      to: ['q6']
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
  automaton = StepAutomaton.fromJSON(DEFAULT_JSON);
  
  // Initialize Alphabet UI
  $('input-alphabet').value = automaton.alphabet.join(', ');

  // Input
  $('input-text').value = 'a ⟨|b,c|⟩ ⟨|e,f|⟩';

  // Buttons
  $('btn-update-alpha').addEventListener('click', updateAlphabet);
  $('btn-parse-input').addEventListener('click', parseAndPrepare);
  $('btn-step-back').addEventListener('click', stepBack);
  $('btn-step-fwd').addEventListener('click', stepForward);
  $('btn-run-all').addEventListener('click', runAll);
  $('btn-reset-sim').addEventListener('click', resetSimulation);
  $('btn-play').addEventListener('click', togglePlay);
  $('btn-add-state').addEventListener('click', openAddStateModal);
  $('btn-add-trans').addEventListener('click', openAddTransModal);
  $('modal-close').addEventListener('click', closeModal);
  $('modal-overlay').addEventListener('click', e => { if (e.target === $('modal-overlay')) closeModal(); });

  // Graph container
  const graphEl = $('graph-container');
  initGraph(graphEl);
  graphReady = true;
  
  // Render Left Panel UI
  renderEditorUI();
  updateAutomatonInfo();
  syncTransitionTable();
  renderGraph(automaton, new Set());

  // Speed slider
  $('speed-slider').addEventListener('input', () => {
    if (playInterval) { togglePlay(); togglePlay(); }
  });
}

// ─── Automaton loading ─────────────────────────────────────────────────────────

function updateAlphabet() {
  const raw = $('input-alphabet').value;
  const alpha = raw.split(',').map(s => s.trim()).filter(Boolean);
  automaton.setAlphabet(alpha);
  updateAutomatonInfo();
  showSuccess('Alphabet updated');
}

function renderEditorUI() {
  const list = $('states-list');
  list.innerHTML = '';
  
  for (const s of automaton.states.values()) {
    const item = document.createElement('div');
    item.style.cssText = 'display:flex; align-items:center; gap:8px; background:rgba(0,0,0,0.2); padding:6px 10px; border-radius:6px; border:1px solid var(--border-light);';
    item.innerHTML = `
      <span style="font-family:var(--font-mono); font-weight:600; flex:1;">${escHtml(s.id)}</span>
      <label style="font-size:10px; cursor:pointer;"><input type="checkbox" class="cb-start" data-id="${s.id}" ${s.isStart ? 'checked' : ''}> Start</label>
      <label style="font-size:10px; cursor:pointer;"><input type="checkbox" class="cb-accept" data-id="${s.id}" ${s.isAccepting ? 'checked' : ''}> Accept</label>
      <button class="btn btn-sm btn-del-state" data-id="${s.id}" style="color:var(--red); border-color:rgba(239,68,68,0.3); padding:2px 6px;">✕</button>
    `;
    list.appendChild(item);
  }

  // Bind events for states
  list.querySelectorAll('.cb-start').forEach(cb => {
    cb.addEventListener('change', e => {
      const id = e.target.dataset.id;
      const acceptCb = list.querySelector(`.cb-accept[data-id="${id}"]`);
      automaton.updateState(id, e.target.checked, acceptCb.checked);
      renderEditorUI(); // Re-render to enforce single start state visually
      updateAutomatonInfo();
      renderGraph(automaton, new Set());
    });
  });

  list.querySelectorAll('.cb-accept').forEach(cb => {
    cb.addEventListener('change', e => {
      const id = e.target.dataset.id;
      const startCb = list.querySelector(`.cb-start[data-id="${id}"]`);
      automaton.updateState(id, startCb.checked, e.target.checked);
      updateAutomatonInfo();
      renderGraph(automaton, new Set());
    });
  });

  list.querySelectorAll('.btn-del-state').forEach(btn => {
    btn.addEventListener('click', e => {
      try {
        automaton.removeState(e.target.dataset.id);
        renderEditorUI();
        syncTransitionTable();
        updateAutomatonInfo();
        renderGraph(automaton, new Set());
        showSuccess(`State '${e.target.dataset.id}' removed.`);
      } catch (err) {
        showError(err.message);
      }
    });
  });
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
  if (graphReady) highlightStates(new Set());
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
  
  if (accepted) {
    showSuccess('String Accepted!');
  } else {
    showError('String Rejected!');
  }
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

  window._deleteSeqTrans = function(from, symbol, to) {
    automaton.removeSequentialTransition(from, symbol, to);
    syncTransitionTable();
    updateAutomatonInfo();
    renderGraph(automaton, new Set());
  };

  window._deleteStepTrans = function(from, stepStr, to) {
    const step = JSON.parse(decodeURIComponent(stepStr));
    automaton.removeStepTransition(from, step, to);
    syncTransitionTable();
    updateAutomatonInfo();
    renderGraph(automaton, new Set());
  };

  for (const [key, targets] of automaton.delta) {
    const [from, symbol] = key.split('::');
    for (const to of targets) {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td class="ta-from">${escHtml(from)}</td>
        <td><span class="badge badge-seq">seq</span></td>
        <td class="ta-label">${escHtml(symbol)}</td>
        <td class="ta-to">${escHtml(to)}</td>
        <td><button onclick="_deleteSeqTrans('${escHtml(from)}', '${escHtml(symbol)}', '${escHtml(to)}')" class="btn btn-sm" style="color:var(--red); border-color:rgba(239,68,68,0.3); padding:2px 6px;">✕</button></td>`;
      tbody.appendChild(tr);
    }
  }
  for (const g of automaton.gamma) {
    const inner = g.step.map(({ symbol, count }) =>
      count > 1 ? `${symbol}×${count}` : symbol
    ).join(', ');
    const stepStr = encodeURIComponent(JSON.stringify(g.step));
    for (const to of g.to) {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td class="ta-from">${escHtml(g.from)}</td>
        <td><span class="badge badge-step">step</span></td>
        <td class="ta-label">⟨|${escHtml(inner)}|⟩</td>
        <td class="ta-to">${escHtml(to)}</td>
        <td><button onclick="_deleteStepTrans('${escHtml(g.from)}', '${stepStr}', '${escHtml(to)}')" class="btn btn-sm" style="color:var(--red); border-color:rgba(239,68,68,0.3); padding:2px 6px;">✕</button></td>`;
      tbody.appendChild(tr);
    }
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
      renderEditorUI();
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
      renderGraph(automaton, new Set());
      syncTransitionTable();
      updateAutomatonInfo();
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
