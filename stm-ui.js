/**
 * stm-ui.js
 * UI wiring for Step Turing Machine
 */

import { StepTuringMachine } from './stm.js';
import { initGraph, renderGraph, highlightStates } from './graph.js';

let stm = new StepTuringMachine(3);
let playInterval = null;

const $ = id => document.getElementById(id);

export function init() {
  // Add some default states
  stm.addState('q0', true, false);
  stm.addState('q1', false, false);
  stm.addState('q2', false, false);
  stm.addState('q3', false, false);
  stm.addState('q4', false, false);
  stm.addState('q5', false, true);

  // Add default transitions to demonstrate
  stm.addDelta('q0', '1', 0, 'q1'); // Read '1', write to row 0, move input R
  stm.addDelta('q1', '0', 1, 'q2'); // Read '0', write to row 1, move input R
  stm.addDelta('q2', '1', 2, 'q3'); // Read '1', write to row 2, move input R
  stm.addEta('q3', ['1', '0', '1'], [{symbol:'a', count:1}, {symbol:'b', count:1}], ['x', 'y', 'z'], 'S', 'q4'); // Step a,b, move S
  stm.addGamma('q4', 0, 'x', '1', 'q5'); // Read 'x' from row 0, write '1' to output

  $('input-initial-tape').value = '101';

  // Event Listeners
  $('btn-add-state').addEventListener('click', openAddStateModal);
  $('btn-add-trans').addEventListener('click', openAddTransModal);
  $('btn-init').addEventListener('click', initSimulation);
  $('btn-step-fwd').addEventListener('click', stepForward);
  $('btn-play').addEventListener('click', togglePlay);
  $('btn-reset-sim').addEventListener('click', resetSimulation);
  $('modal-overlay').addEventListener('click', e => { if (e.target === $('modal-overlay')) closeModal(); });

  $('speed-slider').addEventListener('input', () => {
    if (playInterval) { togglePlay(); togglePlay(); }
  });

  renderEditorUI();
  syncTransitionTable();
  initGraph($('graph-container'));
  renderGraph(stm);
}

function renderEditorUI() {
  const list = $('states-list');
  list.innerHTML = '';
  
  for (const s of stm.states.values()) {
    const item = document.createElement('div');
    item.style.cssText = 'display:flex; align-items:center; gap:8px; background:rgba(0,0,0,0.2); padding:6px 10px; border-radius:6px; border:1px solid var(--border-light);';
    item.innerHTML = `
      <span style="font-family:var(--font-mono); font-weight:600; flex:1;">${s.id}</span>
      <label style="font-size:10px; cursor:pointer;"><input type="checkbox" class="cb-start" data-id="${s.id}" ${s.isStart ? 'checked' : ''}> Start</label>
      <label style="font-size:10px; cursor:pointer;"><input type="checkbox" class="cb-accept" data-id="${s.id}" ${s.isAccepting ? 'checked' : ''}> Accept</label>
      <button class="btn btn-sm btn-del-state" data-id="${s.id}" style="color:var(--red); border-color:rgba(239,68,68,0.3); padding:2px 6px;">✕</button>
    `;
    list.appendChild(item);
  }

  list.querySelectorAll('.cb-start').forEach(cb => {
    cb.addEventListener('change', e => {
      const id = e.target.dataset.id;
      const acceptCb = list.querySelector(`.cb-accept[data-id="${id}"]`);
      stm.removeState(id);
      stm.addState(id, e.target.checked, acceptCb.checked);
      renderEditorUI();
    });
  });

  list.querySelectorAll('.cb-accept').forEach(cb => {
    cb.addEventListener('change', e => {
      const id = e.target.dataset.id;
      const startCb = list.querySelector(`.cb-start[data-id="${id}"]`);
      stm.removeState(id);
      stm.addState(id, startCb.checked, e.target.checked);
      renderEditorUI();
    });
  });

  list.querySelectorAll('.btn-del-state').forEach(btn => {
    btn.addEventListener('click', e => {
      stm.removeState(e.target.dataset.id);
      renderEditorUI();
      syncTransitionTable();
    });
  });

  if (window.d3) renderGraph(stm);
}

function syncTransitionTable() {
  const tbody = $('trans-table-body');
  tbody.innerHTML = '';

  window._delTrans = function(type, idx) {
    stm.removeTransition(type, idx);
    syncTransitionTable();
  };

  stm.delta.forEach((t, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td style="color:var(--accent);">${t.from}</td>
      <td><span class="badge badge-seq">δ (Read)</span></td>
      <td style="font-family:var(--font-mono);">Read '${t.readInput}', Write Row ${t.writeRow}</td>
      <td style="color:var(--green);">${t.to}</td>
      <td><button onclick="_delTrans('delta', ${i})" class="btn btn-sm" style="color:var(--red); padding:2px 6px;">✕</button></td>`;
    tbody.appendChild(tr);
  });

  stm.gamma.forEach((t, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td style="color:var(--accent);">${t.from}</td>
      <td><span class="badge badge-step">γ (Write)</span></td>
      <td style="font-family:var(--font-mono);">Row ${t.readRow} == '${t.expectedPlanarSymbol}', Write '${t.writeOutput}'</td>
      <td style="color:var(--green);">${t.to}</td>
      <td><button onclick="_delTrans('gamma', ${i})" class="btn btn-sm" style="color:var(--red); padding:2px 6px;">✕</button></td>`;
    tbody.appendChild(tr);
  });

  stm.eta.forEach((t, i) => {
    const tr = document.createElement('tr');
    const stepStr = t.step.map(s => s.count > 1 ? `${s.symbol}×${s.count}` : s.symbol).join(',');
    tr.innerHTML = `<td style="color:var(--accent);">${t.from}</td>
      <td><span class="badge badge-accept" style="color:#059669;">η (Step)</span></td>
      <td style="font-family:var(--font-mono);">Col [${t.readColArray.join(',')}], Step ⟨|${stepStr}|⟩, Move ${t.move}</td>
      <td style="color:var(--green);">${t.to}</td>
      <td><button onclick="_delTrans('eta', ${i})" class="btn btn-sm" style="color:var(--red); padding:2px 6px;">✕</button></td>`;
    tbody.appendChild(tr);
  });

  if (window.d3) renderGraph(stm);
}

function initSimulation() {
  const input = $('input-initial-tape').value.trim();
  try {
    stm.initSimulation(input);
    renderTapes(stm.snapshotTapes());
    renderTrace();
    if (stm.trace.length > 0) highlightStates(stm.trace[stm.trace.length-1].states);
    updateControls();
    $('acceptance-badge').className = 'badge badge-neutral';
    $('acceptance-badge').textContent = '—';
    showSuccess('STM Initialized');
  } catch (e) {
    showError(e.message);
  }
}

function renderTapes(snapshot) {
  // Input
  const inContainer = $('ui-tape-input');
  inContainer.innerHTML = snapshot.input.map((sym, i) => 
    `<div class="tape-cell ${i === snapshot.inputHead ? 'active' : ''}">${sym}</div>`
  ).join('');

  // Output
  const outContainer = $('ui-tape-output');
  outContainer.innerHTML = snapshot.output.map((sym, i) => 
    `<div class="tape-cell ${i === snapshot.outputHead ? 'active' : ''}">${sym}</div>`
  ).join('');

  // Planar
  const planContainer = $('ui-tape-planar');
  planContainer.innerHTML = '';
  for (let r = 0; r < stm.planarRows; r++) {
    const rowDiv = document.createElement('div');
    rowDiv.className = 'planar-row';
    rowDiv.innerHTML = snapshot.planar.map((col, c) => 
      `<div class="tape-cell ${c === snapshot.planarHead ? 'active' : ''}">${col[r]}</div>`
    ).join('');
    planContainer.appendChild(rowDiv);
  }
}

function renderTrace() {
  const list = $('trace-list');
  list.innerHTML = '';
  for (const entry of stm.trace) {
    const li = document.createElement('li');
    li.className = 'trace-item ' + (entry === stm.trace[stm.trace.length-1] ? 'trace-item-current' : '');
    const states = [...entry.states].join(', ') || '∅';
    li.innerHTML = `
      <div style="font-size:10px;color:var(--text-muted);font-weight:bold;">Step ${entry.step} &nbsp; States: {${states}}</div>
      <div style="margin-top:4px;font-family:var(--font-mono);font-size:12px;color:var(--gold);">${entry.action}</div>
    `;
    list.appendChild(li);
  }
  list.scrollTop = list.scrollHeight;
}

function stepForward() {
  if (stm.isHalted) return;
  const stepped = stm.stepForward();
  renderTapes(stm.snapshotTapes());
  renderTrace();
  if (stm.trace.length > 0) highlightStates(stm.trace[stm.trace.length-1].states);
  checkAcceptance();
  updateControls();
  if (!stepped) showInfo('Machine Halted (No valid transitions)');
}

function checkAcceptance() {
  if (!stm.isHalted) return;
  const accepted = stm.isAcceptingNow();
  const badge = $('acceptance-badge');
  badge.className = `badge ${accepted ? 'badge-accept' : 'badge-reject'}`;
  badge.textContent = accepted ? '✓ ACCEPTED' : '✗ REJECTED';
  if (accepted) showSuccess('STM Accepted!');
  else showError('STM Rejected!');
}

function togglePlay() {
  if (playInterval) { stopPlay(); return; }
  const ms = 1600 - Number($('speed-slider').value) * 150;
  $('btn-play').textContent = '⏸ Pause';
  $('btn-play').classList.add('playing');
  playInterval = setInterval(() => {
    if (stm.isHalted) { stopPlay(); return; }
    stepForward();
  }, ms);
}

function stopPlay() {
  if (playInterval) { clearInterval(playInterval); playInterval = null; }
  $('btn-play').textContent = '▶ Play';
  $('btn-play').classList.remove('playing');
}

function resetSimulation() {
  stopPlay();
  stm.resetSimulation();
  $('ui-tape-input').innerHTML = '';
  $('ui-tape-output').innerHTML = '';
  $('ui-tape-planar').innerHTML = '';
  $('trace-list').innerHTML = '<li class="trace-empty">Initialize machine to start trace.</li>';
  updateControls();
  highlightStates(new Set());
  $('acceptance-badge').className = 'badge badge-neutral';
  $('acceptance-badge').textContent = '—';
}

function updateControls() {
  const hasSim = stm.trace.length > 0;
  const done = stm.isHalted;
  $('btn-step-fwd').disabled = !hasSim || done;
  $('btn-play').disabled = !hasSim || done;
  $('btn-reset-sim').disabled = !hasSim;
}

// Modals
function openAddStateModal() {
  $('modal-content').innerHTML = `
    <div class="modal-header">
      <span class="modal-title">Add State</span>
      <button class="modal-close" onclick="closeModal()">✕</button>
    </div>
    <div id="modal-body" style="display:flex;flex-direction:column;gap:10px;margin-top:10px;">
      <label style="font-size:12px;color:var(--text-dim);">State ID <input id="m-state-id" class="modal-input"></label>
      <label style="font-size:12px;color:var(--text-dim);display:flex;align-items:center;gap:6px;">
        <input type="checkbox" id="m-is-start"> Start State
      </label>
      <label style="font-size:12px;color:var(--text-dim);display:flex;align-items:center;gap:6px;">
        <input type="checkbox" id="m-is-accept"> Accepting State
      </label>
      <button class="btn btn-primary" id="m-submit-state">Add</button>
    </div>`;
  openModal();
  $('m-submit-state').onclick = () => {
    const id = $('m-state-id').value.trim();
    if (id) {
      try {
        stm.addState(id, $('m-is-start').checked, $('m-is-accept').checked);
        renderEditorUI();
        closeModal();
      } catch (e) { showError(e.message); }
    }
  };
}

function openAddTransModal() {
  const states = [...stm.states.keys()].map(id => `<option value="${id}">${id}</option>`).join('');
  $('modal-content').innerHTML = `
    <div class="modal-header">
      <span class="modal-title">Add Transition</span>
      <button class="modal-close" onclick="closeModal()">✕</button>
    </div>
    <div id="modal-body" style="display:flex;flex-direction:column;gap:10px;margin-top:10px;">
      <label style="font-size:12px;color:var(--text-dim);">Type
        <select id="m-type" class="modal-input" onchange="window.updateTransFields()">
          <option value="delta">δ (Read Input)</option>
          <option value="gamma">γ (Write Output)</option>
          <option value="eta">η (Step / Planar)</option>
        </select>
      </label>
      <label style="font-size:12px;color:var(--text-dim);">From <select id="m-from" class="modal-input">${states}</select></label>
      <div id="m-dynamic-fields" style="display:flex;flex-direction:column;gap:10px;"></div>
      <label style="font-size:12px;color:var(--text-dim);">To <select id="m-to" class="modal-input">${states}</select></label>
      <button class="btn btn-primary" id="m-submit-trans">Add</button>
    </div>`;
  
  window.updateTransFields = function() {
    const type = $('m-type').value;
    const df = $('m-dynamic-fields');
    if (type === 'delta') {
      df.innerHTML = `
        <label style="font-size:12px;color:var(--text-dim);">Read Input Symbol (* for any)<input id="m-read-in" class="modal-input" placeholder="1"></label>
        <label style="font-size:12px;color:var(--text-dim);">Write to Planar Row (0-2)<input id="m-write-row" class="modal-input" type="number" min="0" max="2" value="0"></label>
      `;
    } else if (type === 'gamma') {
      df.innerHTML = `
        <label style="font-size:12px;color:var(--text-dim);">Read Planar Row (0-2)<input id="m-read-row" class="modal-input" type="number" min="0" max="2" value="0"></label>
        <label style="font-size:12px;color:var(--text-dim);">Expected Symbol<input id="m-exp-sym" class="modal-input" placeholder="1"></label>
        <label style="font-size:12px;color:var(--text-dim);">Write Output Symbol<input id="m-write-out" class="modal-input" placeholder="1"></label>
      `;
    } else {
      df.innerHTML = `
        <label style="font-size:12px;color:var(--text-dim);">Read Col [r0,r1,r2] (* for any)<input id="m-read-col" class="modal-input" placeholder="1,*,*"></label>
        <label style="font-size:12px;color:var(--text-dim);">Step (comma separated)<input id="m-step" class="modal-input" placeholder="a,b"></label>
        <label style="font-size:12px;color:var(--text-dim);">Write Col [r0,r1,r2] (* to keep)<input id="m-write-col" class="modal-input" placeholder="1,*,*"></label>
        <label style="font-size:12px;color:var(--text-dim);">Move Planar<select id="m-move" class="modal-input"><option value="R">Right</option><option value="L">Left</option></select></label>
      `;
    }
  };
  
  window.updateTransFields();
  openModal();

  $('m-submit-trans').onclick = () => {
    const type = $('m-type').value;
    const from = $('m-from').value;
    const to = $('m-to').value;
    
    try {
      if (type === 'delta') {
        stm.addDelta(from, $('m-read-in').value, parseInt($('m-write-row').value), to);
      } else if (type === 'gamma') {
        stm.addGamma(from, parseInt($('m-read-row').value), $('m-exp-sym').value, $('m-write-out').value, to);
      } else {
        const readCol = $('m-read-col').value.split(',').map(s=>s.trim());
        const writeCol = $('m-write-col').value.split(',').map(s=>s.trim());
        const stepRaw = $('m-step').value.split(',').map(s=>s.trim()).filter(Boolean);
        const step = stepRaw.reduce((acc, sym) => {
          const ex = acc.find(e => e.symbol === sym);
          if (ex) ex.count++; else acc.push({ symbol: sym, count: 1 });
          return acc;
        }, []);
        stm.addEta(from, readCol, step, writeCol, $('m-move').value, to);
      }
      syncTransitionTable();
      closeModal();
    } catch(e) { showError(e.message); }
  };
}

window.closeModal = closeModal;
function openModal() { $('modal-overlay').classList.add('visible'); }
function closeModal() { $('modal-overlay').classList.remove('visible'); }

function showToast(msg, type = 'info') {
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
function showError(msg) { showToast(msg, 'error'); }
function showSuccess(msg) { showToast(msg, 'success'); }
function showInfo(msg) { showToast(msg, 'info'); }
