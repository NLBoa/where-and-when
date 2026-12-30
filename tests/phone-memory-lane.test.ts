import { expect, test } from 'vitest';
import { savesByHolding } from '../client/src/phone/MemoryLane.tsx';

test('only iPhones and iPads are told to hold a photo to save it', () => {
  const says = (userAgent: string, maxTouchPoints: number) => savesByHolding({ userAgent, maxTouchPoints });
  expect(says('Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) Safari/604.1', 5)).toBe(true);
  expect(says('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 5)).toBe(true);
  expect(says('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 0)).toBe(false);
  expect(says('Mozilla/5.0 (Linux; Android 16) Chrome/143.0 Mobile', 5)).toBe(false);
});
