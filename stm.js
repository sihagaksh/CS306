/**
 * stm.js
 * Core Step Turing Machine (STM) engine.
 * Based on "Step Automata" (arXiv:2603.08043v1).
 */

import { multisetsEqual } from './automaton.js';

export class StepTuringMachine {
  constructor(planarRows = 3) {
    this.states = new Map(); // id -> { id, isStart, isAccepting }
    this.planarRows = planarRows;
    
    // Transitions
    this.delta = []; // Input reading (δ)
    this.gamma = []; // Output writing (γ)
    this.eta = [];   // Step transitions (η)

    this.resetSimulation();
  }

  addState(id, isStart = false, isAccepting = false) {
    if (this.states.has(id)) throw new Error(`State ${id} already exists`);
    if (isStart) {
      for (const s of this.states.values()) s.isStart = false;
    }
    this.states.set(id, { id, isStart, isAccepting });
  }

  removeState(id) {
    this.states.delete(id);
    this.delta = this.delta.filter(t => t.from !== id && t.to !== id);
    this.gamma = this.gamma.filter(t => t.from !== id && t.to !== id);
    this.eta = this.eta.filter(t => t.from !== id && t.to !== id);
  }

  // δ: Read from input, write to planar[row], move input right
  addDelta(from, readInput, writeRow, to) {
    this.delta.push({ from, readInput, writeRow, to });
  }

  // γ: Read from planar[row], write to output, move output right
  addGamma(from, readRow, expectedPlanarSymbol, writeOutput, to) {
    this.gamma.push({ from, readRow, expectedPlanarSymbol, writeOutput, to });
  }

  // η: Read planar col, execute step U, write planar col, move planar L/R
  addEta(from, readColArray, step, writeColArray, move, to) {
    this.eta.push({ from, readColArray, step, writeColArray, move, to });
  }

  removeTransition(type, index) {
    if (type === 'delta') this.delta.splice(index, 1);
    else if (type === 'gamma') this.gamma.splice(index, 1);
    else if (type === 'eta') this.eta.splice(index, 1);
  }

  getStartStates() {
    const starts = [...this.states.values()].filter(s => s.isStart).map(s => s.id);
    return starts;
  }

  // --- Simulation State ---
  resetSimulation() {
    this.inputTape = [];
    this.inputHead = 0;
    
    this.outputTape = [];
    this.outputHead = 0;

    // Planar tape is an array of columns. Each column is an array of size `planarRows`.
    this.planarTape = [this._createEmptyCol()]; 
    this.planarHead = 0;

    this.currentStates = new Set();
    this.trace = [];
    this.isHalted = false;
  }

  _createEmptyCol() {
    return Array(this.planarRows).fill('◻');
  }

  initSimulation(inputString) {
    this.resetSimulation();
    this.inputTape = inputString.split('');
    if (this.inputTape.length === 0) this.inputTape = ['◻'];
    
    const starts = this.getStartStates();
    if (starts.length === 0) throw new Error("No start state defined");
    this.currentStates = new Set(starts);
    
    this.trace.push({
      step: 0,
      states: new Set(this.currentStates),
      action: 'Init',
      tapes: this.snapshotTapes()
    });
  }

  snapshotTapes() {
    return {
      input: [...this.inputTape],
      inputHead: this.inputHead,
      output: [...this.outputTape],
      outputHead: this.outputHead,
      planar: this.planarTape.map(col => [...col]),
      planarHead: this.planarHead
    };
  }

  // Returns true if a step was taken
  stepForward() {
    if (this.isHalted) return false;
    
    const nextStates = new Set();
    const actionsTaken = [];
    
    // In actual non-deterministic STM, all paths are explored.
    // For simplicity in UI visualization, we will trace all possible next configurations.
    // But since tapes are global in our visualizer, we assume deterministic execution or we just apply the first matching transition for the visual tape.
    // To be precise: If it's non-deterministic, maintaining multiple tape universes is hard.
    // We will just execute the FIRST valid transition we find for the first active state.
    
    let transitionApplied = false;
    
    for (const state of this.currentStates) {
      if (transitionApplied) break;

      const currentInputSym = this.inputHead < this.inputTape.length ? this.inputTape[this.inputHead] : '◻';
      const currentPlanarCol = this.planarTape[this.planarHead] || this._createEmptyCol();

      // Check Delta (δ)
      for (const t of this.delta) {
        if (t.from === state && (t.readInput === currentInputSym || t.readInput === '*')) {
          // Apply Delta
          this.planarTape[this.planarHead] = [...currentPlanarCol];
          this.planarTape[this.planarHead][t.writeRow] = currentInputSym;
          this.inputHead++;
          nextStates.add(t.to);
          actionsTaken.push(`δ: Read ${currentInputSym}, Write to Planar Row ${t.writeRow}`);
          transitionApplied = true;
          break;
        }
      }
      if (transitionApplied) break;

      // Check Gamma (γ)
      for (const t of this.gamma) {
        if (t.from === state && currentPlanarCol[t.readRow] === t.expectedPlanarSymbol) {
          // Apply Gamma
          this.outputTape[this.outputHead] = t.writeOutput;
          this.outputHead++;
          nextStates.add(t.to);
          actionsTaken.push(`γ: Read Planar Row ${t.readRow} ('${t.expectedPlanarSymbol}'), Write '${t.writeOutput}' to Output`);
          transitionApplied = true;
          break;
        }
      }
      if (transitionApplied) break;

      // Check Eta (η)
      for (const t of this.eta) {
        let matchCol = true;
        for (let r=0; r<this.planarRows; r++) {
          if (t.readColArray[r] !== '*' && t.readColArray[r] !== currentPlanarCol[r]) {
            matchCol = false;
            break;
          }
        }
        if (t.from === state && matchCol) {
          // Apply Eta
          const newCol = [...currentPlanarCol];
          for (let r=0; r<this.planarRows; r++) {
            if (t.writeColArray[r] !== '*') newCol[r] = t.writeColArray[r];
          }
          this.planarTape[this.planarHead] = newCol;
          
          if (t.move === 'R') {
            this.planarHead++;
            if (this.planarHead >= this.planarTape.length) {
              this.planarTape.push(this._createEmptyCol());
            }
          } else if (t.move === 'L') {
            this.planarHead--;
            if (this.planarHead < 0) {
              this.planarTape.unshift(this._createEmptyCol());
              this.planarHead = 0;
            }
          }

          nextStates.add(t.to);
          const stepStr = t.step.map(s => s.count > 1 ? `${s.symbol}×${s.count}` : s.symbol).join(',');
          actionsTaken.push(`η: Step ⟨|${stepStr}|⟩, Move ${t.move}`);
          transitionApplied = true;
          break;
        }
      }
    }

    if (!transitionApplied) {
      this.isHalted = true;
      return false; // No valid transitions, halted
    }

    this.currentStates = nextStates;
    this.trace.push({
      step: this.trace.length,
      states: new Set(this.currentStates),
      action: actionsTaken.join(' | '),
      tapes: this.snapshotTapes()
    });

    return true;
  }

  isAcceptingNow() {
    for (const q of this.currentStates) {
      if (this.states.get(q)?.isAccepting) return true;
    }
    return false;
  }
}
