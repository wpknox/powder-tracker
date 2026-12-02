import { describe, expect, it } from 'vitest';
import { activityToDay, isSkiActivity, morePages, nearestResort, STRAVA_MAX_PAGES, STRAVA_PAGE, syncAfter } from './strava';

const resorts = [
	{ id: 'breck', lat: 39.4817, lon: -106.0384 },
	{ id: 'keystone', lat: 39.6045, lon: -105.9498 },
	{ id: 'abasin', lat: 39.6423, lon: -105.8717 }
];

describe('strava', () => {
	it('keeps ski and snowboard activities only', () => {
		expect(isSkiActivity({ sport_type: 'AlpineSki' })).toBe(true);
		expect(isSkiActivity({ sport_type: 'Snowboard' })).toBe(true);
		expect(isSkiActivity({ type: 'AlpineSki' })).toBe(true);
		expect(isSkiActivity({ sport_type: 'Run' })).toBe(false);
	});
	it('matches the nearest resort within reach', () => {
		expect(nearestResort([39.48, -106.06], resorts)?.id).toBe('breck');
		expect(nearestResort([39.633, -105.876], resorts)?.id).toBe('abasin');
		expect(nearestResort([39.74, -104.99], resorts)).toBeNull(); // Denver
		expect(nearestResort([], resorts)).toBeNull();
		expect(nearestResort(null, resorts)).toBeNull();
	});
	it('turns an activity into a ski day in US units', () => {
		const d = activityToDay(
			{
				id: 123,
				name: 'Pow day at Breck',
				sport_type: 'AlpineSki',
				start_date_local: '2027-01-16T09:05:00Z',
				start_latlng: [39.48, -106.05],
				distance: 40_000,
				elapsed_time: 6 * 3600,
				total_elevation_gain: 4000,
				max_speed: 20
			},
			resorts
		);
		expect(d).toEqual({
			stravaId: '123',
			date: '2027-01-16',
			resortId: 'breck',
			note: 'Pow day at Breck',
			verticalFt: 13123,
			distanceMi: 24.9,
			durationMin: 360,
			topMph: 44.7
		});
	});
	it('syncs from the season start, then from a few days before the last sync', () => {
		expect(syncAfter(null, '2026-08-01')).toBe(Date.parse('2026-08-01T00:00:00Z') / 1000);
		expect(syncAfter('2027-01-20T00:00:00Z', '2026-08-01')).toBe(Date.parse('2027-01-17T00:00:00Z') / 1000);
	});
});

describe('morePages', () => {
	it('keeps paging while pages are full, up to the cap', () => {
		expect(morePages(STRAVA_PAGE, 1)).toBe(true);
		expect(morePages(37, 1)).toBe(false);
		expect(morePages(0, 2)).toBe(false);
		expect(morePages(STRAVA_PAGE, STRAVA_MAX_PAGES)).toBe(false);
	});
});
