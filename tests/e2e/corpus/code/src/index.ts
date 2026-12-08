import { add, Calculator } from './math.js';

export function total(): number {
  return add(1, 2);
}

export class App {
  readonly calculator = new Calculator();

  run(): number {
    return this.calculator.add(2, 3);
  }
}
