import { total } from './cart.js';

export function checkout(prices: readonly number[]): string {
  return `Total: ${total(prices)}`;
}
