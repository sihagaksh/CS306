import { StepTuringMachine } from './stm.js';

let stm = new StepTuringMachine(3);
stm.addState('q0', true, false);
stm.addState('q1', false, false);
stm.addState('q2', false, false);
stm.addState('q3', false, false);
stm.addState('q4', false, false);
stm.addState('q5', false, true);

stm.addDelta('q0', '1', 0, 'q1');
stm.addDelta('q1', '0', 1, 'q2');
stm.addDelta('q2', '1', 2, 'q3');
stm.addEta('q3', ['1', '0', '1'], [{symbol:'a', count:1}, {symbol:'b', count:1}], ['x', 'y', 'z'], 'L', 'q4');
stm.addGamma('q4', 0, 'x', '1', 'q5');

stm.initSimulation('101');
stm.stepForward(); // q0 -> q1
stm.stepForward(); // q1 -> q2
stm.stepForward(); // q2 -> q3
stm.stepForward(); // q3 -> q4

console.log("Planar Head:", stm.planarHead);
console.log("Planar Tape at head:", stm.getPlanarCol(stm.planarHead));

stm.stepForward(); // q4 -> ?
console.log("Trace:", stm.trace[stm.trace.length-1]);
console.log(`Final State: ${[...stm.currentStates].join(',')}`);
