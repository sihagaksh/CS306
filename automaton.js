/**
 * automaton.js
 * Core Step Automaton engine: data structures + simulation logic
 * Based on: "Step Automata" by Yong Wang (arXiv:2603.08043v1, 2026)
 *
 * A Step Automaton A = (Q, F, δ, γ) where:
 *   Q     : finite set of states
 *   F ⊆ Q : accepting states
 *   δ : (Q \ F) × Σ → 2^Q  (sequential transitions on single symbol)
 *   γ : (Q \ F) × U → 2^Q  (step transitions on a step/multiset)
 */

// ─── Data model ────────────────────────────────────────────────────────────

/**
 * StepAutomaton — holds the full automaton and drives simulation
 */
export class StepAutomaton {
  constructor () {
    /** @type {Map<string, {id:string, isStart:boolean, isAccepting:boolean}>} */
    this.states = new Map();
    /** @type {string[]} */
    this.alphabet = [];
    /**
     * Sequential transitions: δ
     * Key: `${from}::${symbol}`  Value: Set<string> (target state IDs)
     * @type {Map<string, Set<string>>}
     */
    this.delta = new Map();
    /**
     * Step transitions: γ
     * Each entry: { from: string, step: [{symbol, count}], to: string[] }
     * @type {Array<{from:string, step:{symbol:string,count:number}[], to:string[]}>}
     */
    this.gamma = [];

    // Simulation runtime state
    this.simulationTrace = []; // array of trace steps
    this.currentStates = new Set();
    this.inputTokens = [];
    this.simPosition = -1; // index into inputTokens (-1 = before start)
  }

  // ─── Construction helpers ─────────────────────────────────────────────

  reset () {
    this.states.clear();
    this.alphabet = [];
    this.delta.clear();
    this.gamma = [];
    this.simulationTrace = [];
    this.currentStates = new Set();
    this.inputTokens = [];
    this.simPosition = -1;
  }

  addState (id, isStart = false, isAccepting = false) {
    if (this.states.has(id)) throw new Error(`State '${id}' already exists`);
    if (isStart) {
      for (const s of this.states.values()) s.isStart = false;
    }
    this.states.set(id, { id, isStart, isAccepting });
  }

  updateState (id, isStart, isAccepting) {
    const s = this.states.get(id);
    if (!s) throw new Error(`Unknown state '${id}'`);
    if (isStart) {
      for (const other of this.states.values()) other.isStart = false;
    }
    s.isStart = isStart;
    s.isAccepting = isAccepting;
  }

  removeState (id) {
    if (!this.states.has(id)) throw new Error(`Unknown state '${id}'`);
    this.states.delete(id);
    
    // Remove transitions involving this state
    for (const key of this.delta.keys()) {
      if (key.startsWith(`${id}::`)) {
        this.delta.delete(key);
      } else {
        const targets = this.delta.get(key);
        targets.delete(id);
        if (targets.size === 0) this.delta.delete(key);
      }
    }
    
    this.gamma = this.gamma.filter(g => {
      if (g.from === id) return false;
      g.to = g.to.filter(t => t !== id);
      return g.to.length > 0;
    });
  }

  setAlphabet (alphabetArray) {
    this.alphabet = alphabetArray;
  }

  addSequentialTransition (from, symbol, toArray) {
    if (!this.states.has(from)) throw new Error(`Unknown state '${from}'`);
    for (const t of toArray) {
      if (!this.states.has(t)) throw new Error(`Unknown state '${t}'`);
    }
    const key = `${from}::${symbol}`;
    if (!this.delta.has(key)) this.delta.set(key, new Set());
    for (const t of toArray) this.delta.get(key).add(t);
  }

  addStepTransition (from, step, toArray) {
    if (!this.states.has(from)) throw new Error(`Unknown state '${from}'`);
    for (const t of toArray) {
      if (!this.states.has(t)) throw new Error(`Unknown state '${t}'`);
    }
    this.gamma.push({ from, step, to: toArray });
  }

  removeSequentialTransition (from, symbol, to) {
    const key = `${from}::${symbol}`;
    if (this.delta.has(key)) {
      this.delta.get(key).delete(to);
      if (this.delta.get(key).size === 0) {
        this.delta.delete(key);
      }
    }
  }

  removeStepTransition (from, step, to) {
    // We find the rule matching the from state and the exact multiset
    const ruleIdx = this.gamma.findIndex(g => g.from === from && multisetsEqual(g.step, step));
    if (ruleIdx !== -1) {
      const g = this.gamma[ruleIdx];
      g.to = g.to.filter(t => t !== to);
      if (g.to.length === 0) {
        this.gamma.splice(ruleIdx, 1);
      }
    }
  }

  getStartStates () {
    const starts = [];
    for (const s of this.states.values()) {
      if (s.isStart) starts.push(s.id);
    }
    return starts;
  }

  isAccepting (stateId) {
    return this.states.get(stateId)?.isAccepting ?? false;
  }

  // ─── Transition lookup ────────────────────────────────────────────────

  /** δ(q, symbol) → Set<string> */
  seqTransition (q, symbol) {
    return this.delta.get(`${q}::${symbol}`) ?? new Set();
  }

  /**
   * γ(q, step) → Set<string>
   * A step token matches a gamma rule when the multisets are equal.
   */
  stepTransition (q, stepToken) {
    const result = new Set();
    for (const rule of this.gamma) {
      if (rule.from !== q) continue;
      if (multisetsEqual(rule.step, stepToken.value)) {
        for (const t of rule.to) result.add(t);
      }
    }
    return result;
  }

  // ─── Simulation ───────────────────────────────────────────────────────

  /**
   * Load an input token list and initialize simulation state.
   * @param {Array<{type:'symbol'|'step'|'empty', value:any}>} tokens
   */
  initSimulation (tokens) {
    const starts = this.getStartStates();
    if (starts.length === 0) throw new Error('No start state defined');
    this.inputTokens = tokens;
    this.currentStates = new Set(starts);
    this.simPosition = -1;
    this.simulationTrace = [
      {
        step: 0,
        token: null,
        before: new Set(this.currentStates),
        after: new Set(this.currentStates),
        transitions: [],
        label: 'Initial'
      }
    ];
  }

  /**
   * Advance one step in the simulation.
   * Returns the trace entry for this step, or null if already finished.
   */
  stepForward () {
    if (this.simPosition >= this.inputTokens.length - 1) return null;
    this.simPosition++;
    const token = this.inputTokens[this.simPosition];
    const before = new Set(this.currentStates);
    const next = new Set();
    const transitions = [];

    for (const q of before) {
      let targets;
      if (token.type === 'empty') {
        // Empty action (1): q --1--> q
        targets = new Set([q]);
        transitions.push({ from: q, token, targets: new Set([q]), type: 'empty' });
      } else if (token.type === 'symbol') {
        targets = this.seqTransition(q, token.value);
        transitions.push({ from: q, token, targets, type: 'sequential' });
      } else if (token.type === 'step') {
        targets = this.stepTransition(q, token);
        transitions.push({ from: q, token, targets, type: 'step' });
      }
      for (const t of targets) next.add(t);
    }

    this.currentStates = next;

    const entry = {
      step: this.simPosition + 1,
      token,
      before,
      after: new Set(next),
      transitions,
      label: tokenLabel(token)
    };
    this.simulationTrace.push(entry);
    return entry;
  }

  /** Run all remaining steps at once, returns full trace */
  runAll () {
    while (this.simPosition < this.inputTokens.length - 1) {
      this.stepForward();
    }
    return this.simulationTrace;
  }

  isFinished () {
    return this.simPosition >= this.inputTokens.length - 1;
  }

  isAcceptedNow () {
    for (const q of this.currentStates) {
      if (this.isAccepting(q)) return true;
    }
    return false;
  }

  // ─── JSON import/export ───────────────────────────────────────────────

  static fromJSON (obj) {
    const sa = new StepAutomaton();
    sa.alphabet = obj.alphabet ?? [];
    for (const s of (obj.states ?? [])) {
      sa.addState(s.id, false, false); // Add all states first
    }
    for (const s of (obj.states ?? [])) {
      sa.updateState(s.id, s.isStart, s.isAccepting);
    }
    for (const t of (obj.sequentialTransitions ?? [])) {
      sa.addSequentialTransition(t.from, t.symbol, Array.isArray(t.to) ? t.to : [t.to]);
    }
    for (const t of (obj.stepTransitions ?? [])) {
      sa.addStepTransition(t.from, t.step, Array.isArray(t.to) ? t.to : [t.to]);
    }
    return sa;
  }

  toJSON () {
    const seqT = [];
    for (const [key, targets] of this.delta) {
      const [from, symbol] = key.split('::');
      seqT.push({ from, symbol, to: [...targets] });
    }
    return {
      alphabet: this.alphabet,
      states: [...this.states.values()],
      sequentialTransitions: seqT,
      stepTransitions: this.gamma
    };
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Compare two step representations as multisets.
 * Canonical form: sort by symbol, sum counts.
 * @param {Array<{symbol:string,count:number}>} a
 * @param {Array<{symbol:string,count:number}>} b
 */
function multisetsEqual (a, b) {
  const normalize = arr => {
    const m = new Map();
    for (const { symbol, count } of arr) {
      m.set(symbol, (m.get(symbol) ?? 0) + count);
    }
    return m;
  };
  const ma = normalize(a);
  const mb = normalize(b);
  if (ma.size !== mb.size) return false;
  for (const [sym, cnt] of ma) {
    if (mb.get(sym) !== cnt) return false;
  }
  return true;
}

/** Human-readable label for a token */
export function tokenLabel (token) {
  if (!token) return '—';
  if (token.type === 'empty') return '1';
  if (token.type === 'symbol') return token.value;
  // step
  const inner = token.value.map(({ symbol, count }) =>
    count > 1 ? `${symbol}(×${count})` : symbol
  ).join(', ');
  return `⟨|${inner}|⟩`;
}

export { multisetsEqual };
