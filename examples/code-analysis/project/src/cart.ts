import { add } from './math.js';

export function total(prices: readonly number[]): number {
  let sum = 0;
  for (const price of prices) {
    sum = add(sum, price);
  }
  return sum;
}
