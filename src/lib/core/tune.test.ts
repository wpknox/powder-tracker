import { describe, expect, it } from 'vitest';
import { suggestRatio } from './tune';

const pairs = (xs: [number, number][]) => xs.map(([forecast, measured], i) => ({ date: `2027-01-${10 + i}`, forecast, measured }));

describe('suggestRatio', () => {
	it('needs a few real storms', () => {
		expect(suggestRatio(1, pairs([[4, 8], [5, 9], [3, 6]]))).toBeNull();
		expect(suggestRatio(1, pairs([[0.5, 1], [0.2, 0], [1, 1.5], [0, 0.5]]))).toBeNull();
	});
	it('nudges up, damped, when the forecast keeps running low', () => {
		const s = suggestRatio(1, pairs([[4, 8], [5, 9], [3, 6], [6, 11], [2, 1]]));
		expect(s).toEqual({ suggested: 1.35, storms: 5, bias: 1.83 });
	});
	it('nudges down when it runs high, and stays quiet when close', () => {
		expect(suggestRatio(1.2, pairs([[8, 4], [10, 6], [6, 3], [5, 3]]))?.suggested).toBeCloseTo(0.9, 5);
		expect(suggestRatio(1, pairs([[4, 4], [5, 5.5], [3, 3], [6, 6]]))).toBeNull();
	});
});
