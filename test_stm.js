import { StepTuringMachine } from './stm.js';
let stm = new StepTuringMachine(3);
  stm.addState('q0', true, false);
  stm.addState('q1', false, false);
  stm.addState('q2', false, false);
  stm.addState('q3', false, false);
  stm.addState('q4', false, false);
  stm.addState('q5', false, true);

  stm.addDelta('q0', '1', 0, 'q1'); // Read '1', write to row 0, move input R
  stm.addDelta('q1', '0', 1, 'q2'); // Read '0', write to row 1, move input R
  stm.addDelta('q2', '1', 2, 'q3'); // Read '1', write to row 2, move input R
  stm.addEta('q3', ['1', '0', '1'], [{symbol:'a', count:1}, {symbol:'b', count:1}], ['x', 'y', 'z'], 'R', 'q4'); // Step a,b
  stm.addGamma('q4', 0, 'x', '1', 'q5'); // Read 'x' from row 0, write '1' to output
console.log('Success');
