import { describe, expect, it } from 'vitest';
import { seasonStats, type SeasonDay } from './season';

const d = (date: string, resort_id: string, extra: Partial<SeasonDay> = {}): SeasonDay => ({
	date, resort_id, rating: null, vertical_ft: null, top_mph: null, measured: null, ...extra
});
const groups: Record<string, number[]> = { copper: [1], vail: [2], abasin: [1, 2], loveland: [] };

describe('seasonStats', () => {
	it('totals the season and counts pass days like the picks do', () => {
		const s = seasonStats(
			[
				d('2026-07-01', 'copper', { vertical_ft: 99999 }), // last season
				d('2026-12-05', 'copper', { vertical_ft: 20000, rating: 4, measured: 8, top_mph: 48.6 }),
				d('2026-12-05', 'copper', { vertical_ft: 1000 }), // same day logged twice
				d('2026-12-12', 'vail', { vertical_ft: 25000, rating: 5 }),
				d('2026-12-13', 'abasin', { measured: 3 }), // on both passes: Ikon covers it
				d('2027-01-09', 'loveland', { rating: 3 })
			],
			'2026-08-01',
			(id) => groups[id ?? ''] ?? [],
			[
				{ group: 1, days: null },
				{ group: 2, days: 3 }
			]
		);
		expect(s.days).toBe(4);
		expect(s.vertical).toBe(46000);
		expect(s.powderDays).toBe(1);
		expect(s.avgRating).toBe(4);
		expect(s.topMph).toBe(49);
		expect(s.best).toEqual({ date: '2026-12-12', resort_id: 'vail', vertical_ft: 25000 });
		expect(s.passes).toEqual([
			{ group: 1, used: 2, days: null },
			{ group: 2, used: 1, days: 3 }
		]);
		expect(s.months).toEqual([
			{ month: '2026-12', days: 3 },
			{ month: '2027-01', days: 1 }
		]);
		expect(s.resorts[0]).toEqual({ resort_id: 'copper', days: 1 });
	});
});
