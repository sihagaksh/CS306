# Step Automaton Simulator Spec for Claude Code

**Source paper:** *Step Automata* by Yong Wang (arXiv:2603.08043v1, 2026)

---

## 1. Goal

Build a web application that can:

* Define a **Step Automaton (SA)**
* Simulate inputs containing:

  * symbols (`a`)
  * steps (`⟨|b,c|⟩`)
  * empty action (`1`)
* Show step-by-step execution
* Visualize transitions
* Determine acceptance
* Optionally support expressions → automata

---

## 2. Step Automaton Definition

A step automaton:

```
A = (Q, F, δ, γ)
```

* `Q` → finite set of states
* `F ⊆ Q` → accepting states
* `δ : (Q \ F) × Σ → 2^Q` → sequential transitions
* `γ : (Q \ F) × U → 2^Q` → step transitions

---

## 3. Run Semantics

### Unit transitions

* `q --1--> q`
* `q --a--> q'` if `q' ∈ δ(q,a)`
* `q --U--> q'` if `q' ∈ γ(q,U)`

### Path

```
q --Uw--> q''
```

means:

* first consume `U`
* then continue with `w`

---

## 4. Acceptance

A word is accepted if:

```
q0 --w--> q'  where q' ∈ F
```

---

## 5. Important Concept: Step

A **step is a multiset** (NOT ordered)

Example:

```
⟨|b,c|⟩ = {b, c} in parallel
⟨|b,b,c|⟩ = multiset (b appears twice)
```

---

## 6. Input Representation

### Internal format

```json
[
  {"type": "symbol", "value": "a"},
  {"type": "step", "value": [{"symbol": "b", "count": 1}, {"symbol": "c", "count": 1}]},
  {"type": "symbol", "value": "d"}
]
```

---

## 7. Data Structures

### State

```ts
interface State {
  id: string;
  isStart: boolean;
  isAccepting: boolean;
}
```

### Transition

```ts
interface SequentialTransition {
  from: string;
  symbol: string;
  to: string[];
}

interface StepTransition {
  from: string;
  step: StepSymbol[];
  to: string[];
}
```

---

## 8. Simulation Algorithm

```text
current = {startState}

for token in input:
    next = {}
    for q in current:
        if token == 1:
            next.add(q)
        else if symbol:
            next.addAll(δ(q, token))
        else if step:
            next.addAll(γ(q, token))
    current = next

accepted = current ∩ F ≠ ∅
```

---

## 9. Parsing Syntax

Supported:

* `a`
* `1`
* `⟨|b,c|⟩`
* `step(b,c)`

---

## 10. UI Requirements

### Panels

1. Automaton Editor
2. Input Editor
3. Simulation Viewer
4. Graph Visualization

---

## 11. Visualization

* Nodes = states
* Edges:

  * `a` → sequential
  * `⟨|b,c|⟩` → step

---

## 12. Example (IMPORTANT)

Expression:

```
a ⋅ (b ∥ c) ⋅ d
```

### Automaton

* `q0 --a--> q1`
* `q1 --⟨|b,c|⟩--> q2`
* `q2 --d--> q3 (accepting)`

---

## 13. Advanced (Optional)

* Support relation
* Well-nestedness
* Expression → automaton

---

## 14. Errors to Handle

* invalid syntax
* unknown symbols
* missing states
* malformed steps
* invalid transitions

---

## 15. JSON Example

```json
{
  "alphabet": ["a", "b", "c", "d"],
  "states": [
    {"id": "q0", "isStart": true, "isAccepting": false},
    {"id": "q1", "isStart": false, "isAccepting": false},
    {"id": "q2", "isStart": false, "isAccepting": false},
    {"id": "q3", "isStart": false, "isAccepting": true}
  ],
  "sequentialTransitions": [
    {"from": "q0", "symbol": "a", "to": ["q1"]},
    {"from": "q2", "symbol": "d", "to": ["q3"]}
  ],
  "stepTransitions": [
    {
      "from": "q1",
      "step": [
        {"symbol": "b", "count": 1},
        {"symbol": "c", "count": 1}
      ],
      "to": ["q2"]
    }
  ]
}
```

---

## 16. Final Summary

Build a simulator where:

* transitions can consume **multiple actions at once**
* steps are **unordered multisets**
* execution supports **parallel behavior**
* visualization clearly shows concurrency

---
