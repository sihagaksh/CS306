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
stm.addEta('q3', ['1', '0', '1'], [{symbol:'a', count:1}, {symbol:'b', count:1}], ['x', 'y', 'z'], 'S', 'q4');
stm.addGamma('q4', 0, 'x', '1', 'q5');

stm.initSimulation('101');
while(!stm.isHalted) {
  console.log(`State: ${[...stm.currentStates].join(',')}, Head: ${stm.planarHead}`);
  stm.stepForward();
}
console.log(`Final State: ${[...stm.currentStates].join(',')}, Halted: ${stm.isHalted}, Accepting: ${stm.isAcceptingNow()}`);
