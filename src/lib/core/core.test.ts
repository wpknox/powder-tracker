import { describe, expect, it } from 'vitest';
import { buildChairs, buildHours, buildSummary, buildWeekendChairs, ensembleWindows, fmtIn, snowRatio } from './snow';
import { makePick, scoreDay, bestPerResort, weekendDates, weekendPicks, windowSnow } from './recommend';
import { deltaText, evaluateAlerts } from './alerts';
import { dailyObs, summarizeObs, type ObsPoint } from './obs';
import { summarizeGpx } from './gpx';
import { dragStep, moveItem, sameOrder } from './reorder';
import { addDays, addHours, dayType, isHoliday, nowLocalHour, nowLocalMinutes, weekendDays } from './time';
import { DEFAULT_SETTINGS, type DaySummary, type ForecastBlob, type ModelSeries, type Summary } from './types';

const N = 24 * 6;
function series(fill: (i: number) => Partial<{ snow: number; precip: number; temp: number }>, len = N): ModelSeries {
	const s: ModelSeries = { omSnowCm: [], precipMm: [], tempC: [], gustKmh: [], fzlM: [] };
	for (let i = 0; i < len; i++) {
		const v = fill(i);
		s.omSnowCm.push(v.snow ?? 0);
		s.precipMm.push(v.precip ?? ((v.snow ?? 0) * 10) / 7);
		s.tempC.push(v.temp ?? -8);
		s.gustKmh.push(20);
		s.fzlM.push(2500);
	}
	return s;
}
const resort = { ratio_adj: 1, base_ft: 10800, forecast_ft: 11900 };

describe('snow ratio', () => {
	it('is fluffier in the cold and wetter near freezing', () => {
		expect(snowRatio(15)).toBeGreaterThan(snowRatio(30));
		expect(snowRatio(33)).toBe(8);
		expect(snowRatio(null)).toBe(12);
	});
	it('turns 7:1 cm into more inches on a cold storm', () => {
		const blob: ForecastBlob = {
			v: 1,
			fetchedAt: '',
			tz: 'America/Denver',
			start: '2026-12-01T00:00',
			models: { gfs: series(() => ({ snow: 1, temp: -9 })) } // 1 cm/h at ~16°F
		};
		const h = buildHours(blob, resort, '2026-12-01T00:00');
		expect(h[0].omSnowIn).toBeCloseTo(0.394, 2);
		// 10/7 mm water → in × 17
		expect(h[0].snowIn).toBeCloseTo((10 / 7 / 25.4) * 17, 3);
	});
});

describe('model blend', () => {
	it('uses HRRR for the first 48 h, then ECMWF', () => {
		const blob: ForecastBlob = {
			v: 1,
			fetchedAt: '',
			tz: 'America/Denver',
			start: '2026-12-01T00:00',
			models: {
				hrrr: series((i) => (i < 60 ? { snow: 0.5 } : { snow: NaN }), 60),
				ecmwf: series(() => ({ snow: 0.2 })),
				gfs: series(() => ({ snow: 0.1 }))
			}
		};
		const h = buildHours(blob, resort, '2026-12-01T00:00');
		expect(h[10].src).toBe('hrrr');
		expect(h[47].src).toBe('hrrr');
		expect(h[48].src).toBe('ecmwf');
		expect(h[100].src).toBe('ecmwf');
	});
});

describe('summary', () => {
	// Snow only between 22:00 Dec 1 and 04:00 Dec 2 → overnight for Dec 2.
	const blob: ForecastBlob = {
		v: 1,
		fetchedAt: 'x',
		tz: 'America/Denver',
		start: '2026-12-01T00:00',
		models: { gfs: series((i) => (i >= 22 && i < 28 ? { snow: 2 } : {})) }
	};
	const s = buildSummary(blob, null, resort, '2026-12-01T09:00');
	it('puts 4 pm–6 am snow in the next day’s overnight bucket', () => {
		const d2 = s.days.find((d) => d.date === '2026-12-02')!;
		expect(d2.overnight).toBeGreaterThan(5);
		expect(d2.day).toBe(0);
		const d1 = s.days.find((d) => d.date === '2026-12-01')!;
		expect(d1.overnight).toBe(0);
		expect(d1.snow).toBeGreaterThan(0); // 22–24 h falls on Dec 1's calendar day
	});
	it('starts chairs at the current 6 h block', () => {
		expect(s.chairs).toHaveLength(12);
		expect(s.chairs[0].start).toBe('2026-12-01T06:00');
		const storm = s.chairs.find((c) => c.start === '2026-12-02T00:00')!;
		expect(storm.level).toBe(3);
	});
	it('keeps lo ≤ mid ≤ hi', () => {
		expect(s.next72.lo).toBeLessThanOrEqual(s.next72.mid);
		expect(s.next72.hi).toBeGreaterThanOrEqual(s.next72.mid);
	});
	it('chairs sum the right hours', () => {
		const hours = buildHours(blob, resort, '2026-12-01T09:00');
		const c = buildChairs(hours, '2026-12-01T23:00');
		expect(c[0].start).toBe('2026-12-01T18:00');
	});
	it('slides the chairlift to Friday–Sunday for the weekend view', () => {
		// Hourly from Tue Dec 1 for 10 days, 1″/h of snow on Saturday Dec 5 from 02:00 to 05:59.
		const hours = Array.from({ length: 240 }, (_, i) => {
			const t = addHours('2026-12-01T00:00', i);
			return { t, snowIn: t >= '2026-12-05T02:00' && t < '2026-12-05T06:00' ? 1 : 0, omSnowIn: 0, tempF: 20, gustMph: 10, fzlFt: 5000, precipIn: 0, src: null };
		});
		const days = Array.from({ length: 10 }, (_, i) => ({ date: addDays('2026-12-01', i) }));
		const c = buildWeekendChairs(hours, '2026-12-01T20:00', days);
		expect(c).toHaveLength(12);
		expect(c[0].start).toBe('2026-12-04T00:00'); // Friday
		expect(c[11].start).toBe('2026-12-06T18:00'); // Sunday evening
		expect(c.find((x) => x.start === '2026-12-05T00:00')?.snow).toBe(4);
		// Saturday afternoon: still this weekend (Sunday left), same Fri–Sun chairs.
		expect(buildWeekendChairs(hours, '2026-12-05T15:00', days)[0].start).toBe('2026-12-04T00:00');
		expect(buildWeekendChairs(hours, '2026-12-01T20:00', days.slice(0, 3))).toEqual([]);
	});
});

describe('consensus headline', () => {
	it('does not let one outlier model set the number', () => {
		const blob: ForecastBlob = {
			v: 1,
			fetchedAt: '',
			tz: 'America/Denver',
			start: '2026-12-01T00:00',
			models: {
				hrrr: series((i) => (i < 24 ? { snow: 2 } : {}), 60),
				gfs: series((i) => (i < 24 ? { snow: 0.6 } : {})),
				ecmwf: series((i) => (i < 24 ? { snow: 0.5 } : {}))
			}
		};
		const ens = {
			v: 1 as const,
			fetchedAt: '',
			model: 'test',
			members: 51,
			start: '2026-12-01T00:00',
			windows: { 'd:2026-12-01': { p10: 2, p50: 4, p90: 6 } }
		};
		const s = buildSummary(blob, ens, resort, '2026-12-01T00:00');
		const d = s.days[0];
		// GFS doesn't vote while HRRR covers the window; ensemble breaks the tie
		// at 17:1: HRRR ~46″ alone; GFS ~14″, ECMWF ~11.5″ → median of the three
		expect(d.snow).toBeLessThan(16);
		expect(d.hi).toBeGreaterThan(30);
		expect(d.lo).toBeLessThan(12);
	});
});

describe('ensemble windows', () => {
	it('computes 10th–90th percentiles across members', () => {
		const members = Array.from({ length: 11 }, (_, m) => Array.from({ length: 96 }, (_, i) => (i < 24 ? m / 24 : 0)));
		const e = ensembleWindows({
			start: '2026-12-01T00:00',
			hourlyMembers: members,
			dates: [],
			dailyMembers: [],
			nowHour: '2026-12-01T00:00',
			model: 'test'
		});
		// member m totals m cm over day 1 → p10 = 1 cm, p90 = 9 cm
		expect(e.windows['d:2026-12-01'].p10).toBeCloseTo(0.4, 1);
		expect(e.windows['d:2026-12-01'].p90).toBeCloseTo(3.5, 1);
		expect(e.windows['h24']).toBeDefined();
	});
});

function day(date: string, overnight: number, extra: Partial<DaySummary> = {}): DaySummary {
	return {
		date,
		snow: overnight,
		lo: overnight,
		hi: overnight,
		overnight,
		onLo: overnight,
		onHi: overnight,
		day: 0,
		dayLo: 0,
		dayHi: 0,
		hiF: 25,
		loF: 10,
		snowTempF: 22,
		gustMph: 20,
		fzlFt: 8000,
		rainRisk: false,
		src: 'ecmwf',
		lowConfidence: false,
		...extra
	};
}

describe('recommendation (doc worked example)', () => {
	const A = { id: 'a', name: 'A', drive_min: 60, crowd: 1, acres: 1800 };
	const B = { id: 'b', name: 'B', drive_min: 60, crowd: 0.3, acres: 3000 };
	const settings = { inchesPerDriveHour: 2, arriveBy: '09:30' };
	it('B wins on a Saturday because A gets tracked out', () => {
		const sat = '2026-12-12';
		expect(dayType(sat)).toBe('weekend');
		const a = scoreDay(A, day(sat, 10), settings);
		const b = scoreDay(B, day(sat, 7), settings);
		expect(b.effective).toBeGreaterThan(a.effective);
	});
	it('A wins on a quiet Tuesday', () => {
		const tue = '2026-12-08';
		const a = scoreDay(A, day(tue, 10), settings);
		const b = scoreDay(B, day(tue, 7), settings);
		expect(a.effective).toBeGreaterThan(b.effective);
	});
	it('drive time costs inches', () => {
		const far = scoreDay({ ...B, drive_min: 180 }, day('2026-12-08', 7), settings);
		const near = scoreDay(B, day('2026-12-08', 7), settings);
		expect(near.effective - far.effective).toBeCloseTo(4, 0);
		expect(far.parts.some((p) => p.label.startsWith('Drive'))).toBe(true);
	});
	it('explains the pick and the snowier runner-up', () => {
		const sat = '2026-12-12';
		const mk = (overnight: number): Summary => ({
			v: 1,
			builtAt: '',
			fetchedAt: '',
			ensembleAt: null,
			tz: 'America/Denver',
			nowHour: '2026-12-11T20:00',
			days: [day('2026-12-11', 0), day(sat, overnight)],
			chairs: [],
			next24: { mid: 0, lo: 0, hi: 0 },
			next48: { mid: 0, lo: 0, hi: 0 },
			next72: { mid: 0, lo: 0, hi: 0 },
			models72: {},
			snowingNow: false
		});
		const best = bestPerResort([A, B], { a: mk(10), b: mk(7) }, settings, '2026-12-11T20:00');
		const pick = makePick(best, '2026-12-11')!;
		expect(pick.best.resortId).toBe('b');
		expect(pick.whyNot?.score.resortId).toBe('a');
		expect(pick.whyNot?.reason).toMatch(/tracked out/);
	});
	it('finds the coming weekend', () => {
		// 2026-12-08 is a Tuesday; days run Mon Dec 7 to Mon Dec 21.
		const days = Array.from({ length: 15 }, (_, i) => day(addDays('2026-12-07', i), 0));
		expect(weekendDates('2026-12-08T07:00', days)).toEqual(['2026-12-12', '2026-12-13']);
		expect(weekendDates('2026-12-12T08:00', days)).toEqual(['2026-12-12', '2026-12-13']); // Sat morning
		expect(weekendDates('2026-12-12T14:00', days)).toEqual(['2026-12-13']); // Sat afternoon
		expect(weekendDates('2026-12-13T09:00', days)).toEqual(['2026-12-13']); // Sun morning
		expect(weekendDates('2026-12-13T15:00', days)).toEqual(['2026-12-19', '2026-12-20']); // Sun afternoon
		expect(weekendDates('2026-12-08T07:00', days.slice(0, 5))).toEqual([]); // forecast ends Friday
	});
	it('picks the weekend even when a weekday is snowier', () => {
		const days = [day('2026-12-09', 12), day('2026-12-10', 0), day('2026-12-11', 0), day('2026-12-12', 3), day('2026-12-13', 5)];
		const s: Summary = {
			v: 1, builtAt: '', fetchedAt: '', ensembleAt: null, tz: 'America/Denver', nowHour: '2026-12-08T20:00', days, chairs: [],
			next24: { mid: 0, lo: 0, hi: 0 }, next48: { mid: 0, lo: 0, hi: 0 }, next72: { mid: 0, lo: 0, hi: 0 }, models72: {}, snowingNow: false
		};
		expect(bestPerResort([B], { b: s }, settings, '2026-12-08T20:00')['b']?.date).toBe('2026-12-09');
		expect(bestPerResort([B], { b: s }, settings, '2026-12-08T20:00', 'weekend')['b']?.date).toBe('2026-12-13');
		const none = makePick(bestPerResort([B], { b: { ...s, days: days.map((d) => ({ ...d, overnight: 0, day: 0, onLo: 0, dayLo: 0 })) } }, settings, '2026-12-08T20:00', 'weekend'), '2026-12-08', 'weekend');
		expect(none?.headline).toMatch(/weekend/);
	});
	it('lets you look at each weekend day, keeping Saturday until noon', () => {
		const days = Array.from({ length: 15 }, (_, i) => day(addDays('2026-12-07', i), 0));
		expect(weekendDays('2026-12-08T07:00', days)).toEqual(['2026-12-12', '2026-12-13']);
		expect(weekendDays('2026-12-12T09:00', days)).toEqual(['2026-12-12', '2026-12-13']);
		expect(weekendDays('2026-12-12T11:00', days)).toEqual(['2026-12-12', '2026-12-13']); // the pick has moved on to Sunday
		expect(weekendDays('2026-12-12T12:00', days)).toEqual(['2026-12-13']);
		expect(weekendDays('2026-12-13T11:00', days)).toEqual(['2026-12-19', '2026-12-20']); // Sunday isn't kept
	});
	it('picks per weekend day as well as over both', () => {
		const days = [day('2026-12-11', 0), day('2026-12-12', 2), day('2026-12-13', 9)];
		const s: Summary = {
			v: 1, builtAt: '', fetchedAt: '', ensembleAt: null, tz: 'America/Denver', nowHour: '2026-12-11T20:00', days, chairs: [],
			next24: { mid: 0, lo: 0, hi: 0 }, next48: { mid: 0, lo: 0, hi: 0 }, next72: { mid: 0, lo: 0, hi: 0 }, models72: {}, snowingNow: false
		};
		const { both, byDay } = weekendPicks([B, A], { b: s, a: null }, settings, '2026-12-11T20:00');
		expect(both['b']?.date).toBe('2026-12-13');
		expect(byDay['2026-12-12']['b']?.date).toBe('2026-12-12');
		expect(byDay['2026-12-13']['b']).toBe(both['b']); // scored once
		expect(byDay['2026-12-12']['a']).toBeNull();
		expect(Object.keys(byDay)).toEqual(['2026-12-12', '2026-12-13']);
		// Saturday 11 am: the pick over both is Sunday's, but Saturday can still be looked at.
		const late = weekendPicks([B], { b: s }, settings, '2026-12-12T11:00');
		expect(late.both['b']?.date).toBe('2026-12-13');
		expect(late.byDay['2026-12-12']['b']?.date).toBe('2026-12-12');
	});
	it('says leave now once today\'s leave time has passed', () => {
		const today = '2026-12-12';
		const s: Summary = {
			v: 1, builtAt: '', fetchedAt: '', ensembleAt: null, tz: 'America/Denver', nowHour: `${today}T09:00`, days: [day(today, 10)], chairs: [],
			next24: { mid: 0, lo: 0, hi: 0 }, next48: { mid: 0, lo: 0, hi: 0 }, next72: { mid: 0, lo: 0, hi: 0 }, models72: {}, snowingNow: false
		};
		const early = bestPerResort([B], { b: s }, settings, `${today}T06:00`, 'soon', { nowMin: 6 * 60 })['b']!;
		expect(early.goNow).toBeUndefined();
		expect(makePick({ b: early }, today)!.chips.some((c) => c.startsWith('Leave ') && !c.startsWith('Leave now'))).toBe(true);
		const late = bestPerResort([B], { b: s }, settings, `${today}T09:00`, 'soon', { nowMin: 9 * 60 + 20 })['b']!;
		expect(late.goNow?.leave).toBe(9 * 60 + 20);
		expect(late.goNow!.arrive).toBe(late.goNow!.leave + late.goNow!.minutes);
		const pick = makePick({ b: late }, today)!;
		expect(pick.chips.find((c) => c.startsWith('Leave now'))).toMatch(/^Leave now, there \d+:\d\d am$/);
		expect(pick.driveTip).toBeNull();
		expect(pick.headline).toMatch(/if you leave now/);
	});
	it('totals the snow you would ski over the weekend', () => {
		const days = [
			day('2026-12-11', 9),
			day('2026-12-12', 4, { day: 1, onLo: 2, onHi: 7, dayLo: 0, dayHi: 2 }),
			day('2026-12-13', 2, { day: 0, onLo: null, onHi: null, dayLo: null, dayHi: null })
		];
		expect(windowSnow(days, ['2026-12-12', '2026-12-13'])).toEqual({ mid: 7, lo: 4, hi: 11 });
		expect(windowSnow(days, ['2026-12-19'])).toBeNull();
	});
});

describe('holidays', () => {
	it('knows the crowded days', () => {
		expect(isHoliday('2026-12-26')).toBe(true);
		expect(isHoliday('2026-11-26')).toBe(true); // Thanksgiving 2026
		expect(isHoliday('2027-01-18')).toBe(true); // MLK 2027
		expect(isHoliday('2027-02-15')).toBe(true); // Presidents' Day 2027
		expect(isHoliday('2026-12-08')).toBe(false);
	});
	it('formats local hours', () => {
		expect(nowLocalHour('America/Denver', new Date('2026-12-02T13:30:00Z'))).toBe('2026-12-02T06:00');
		expect(nowLocalMinutes('America/Denver', new Date('2026-12-02T13:37:00Z'))).toBe(6 * 60 + 37);
		expect(addHours('2026-12-31T22:00', 3)).toBe('2027-01-01T01:00');
	});
});

describe('alerts', () => {
	it('digest shows changes of 1″ or more since last time', () => {
		expect(deltaText(8, undefined)).toBe('');
		expect(deltaText(8, 5)).toBe(' (+3)');
		expect(deltaText(3, 6)).toBe(' (-3)');
		expect(deltaText(5.4, 5)).toBe('');
	});
	const summary = (mid: number, lo: number): Summary => ({
		v: 1,
		builtAt: '',
		fetchedAt: '',
		ensembleAt: null,
		tz: 'America/Denver',
		nowHour: '2026-12-01T12:00',
		days: [day('2026-12-01', 0), day('2026-12-02', mid)],
		chairs: [],
		next24: { mid, lo, hi: mid + 3 },
		next48: { mid, lo, hi: mid + 3 },
		next72: { mid, lo, hi: mid + 3 },
		models72: {},
		snowingNow: false
	});
	const base = {
		resorts: [{ id: 'lv', name: 'Loveland', pinned: true }],
		obs: {},
		settings: DEFAULT_SETTINGS,
		trips: [],
		localHour: '2026-12-01T12:00',
		lastDigest: null
	};
	it('fires once per storm, again only if it grows 3″', () => {
		const first = evaluateAlerts({ ...base, summaries: { lv: summary(8, 4) }, sent: [] });
		expect(first.messages).toHaveLength(1);
		const key = first.messages[0].key;
		const again = evaluateAlerts({ ...base, summaries: { lv: summary(9, 4) }, sent: [{ key, sent_at: '', value: 8 }] });
		expect(again.messages).toHaveLength(0);
		const bigger = evaluateAlerts({ ...base, summaries: { lv: summary(12, 6) }, sent: [{ key, sent_at: '', value: 8 }] });
		expect(bigger.messages).toHaveLength(1);
	});
	it('needs the low end of the range too', () => {
		const r = evaluateAlerts({ ...base, summaries: { lv: summary(8, 1) }, sent: [] });
		expect(r.messages).toHaveLength(0);
	});
	it('sends the 6 am digest only when something changed', () => {
		const at6 = { ...base, localHour: '2026-12-01T06:00', summaries: { lv: summary(5, 2) }, sent: [] };
		expect(evaluateAlerts({ ...at6, lastDigest: { lv: 4.5 } }).messages).toHaveLength(0);
		const d = evaluateAlerts({ ...at6, lastDigest: { lv: 1 } });
		expect(d.messages.map((m) => m.key)).toContain('digest:2026-12-01');
	});
});

describe('SNOTEL', () => {
	const pts: ObsPoint[] = [];
	for (let i = 0; i < 36; i++) {
		const t = addHours('2026-11-30T08:00', i);
		// 30″ base, +6″ between 20:00 and 02:00, then settles 1″
		let d = 30;
		const h = i;
		if (h >= 12) d += Math.min(6, h - 12);
		if (h >= 30) d -= 1;
		pts.push({ t, depth: d, swe: 5, temp: 20 });
	}
	it('measures overnight new snow as the biggest rise', () => {
		const s = summarizeObs('602:CO:SNTL', pts);
		expect(s.overnight).toBe(6);
		expect(s.new24).toBeGreaterThanOrEqual(5);
		expect(s.depthIn).toBe(35);
	});
	it('ignores a single spiky reading', () => {
		const spiky = pts.map((p, i) => (i === 40 ? { ...p, depth: 80 } : p));
		expect(summarizeObs('x', spiky).new24).toBeLessThan(10);
	});
	it('builds daily rows aligned to 6 am', () => {
		const rows = dailyObs(pts);
		const d = rows.find((r) => r.date === '2026-12-01')!;
		expect(d.newIn).toBe(6);
	});
	it('formats inches', () => {
		expect(fmtIn(0.4)).toBe('.4″');
		expect(fmtIn(7.6)).toBe('8″');
	});
});

describe('GPX', () => {
	function seg(fromEle: number, toEle: number, startMs: number, n = 20, stepS = 30) {
		let s = '<trkseg>';
		for (let i = 0; i < n; i++) {
			const ele = fromEle + ((toEle - fromEle) * i) / (n - 1);
			const t = new Date(startMs + i * stepS * 1000).toISOString();
			s += `<trkpt lat="${39.68 + i * 0.0005}" lon="-105.9"><ele>${ele}</ele><time>${t}</time></trkpt>`;
		}
		return s + '</trkseg>';
	}
	const t0 = Date.parse('2026-12-12T16:00:00Z');
	const xml = `<?xml version="1.0"?><gpx><trk>${seg(3300, 3600, t0)}${seg(3600, 3300, t0 + 700_000)}${seg(3300, 3600, t0 + 1400_000)}${seg(3600, 3350, t0 + 2100_000)}</trk></gpx>`;
	it('counts lifts and runs and vertical', () => {
		const s = summarizeGpx(xml);
		expect(s.lifts).toBe(2);
		expect(s.runs).toBe(2);
		expect(s.verticalFt).toBeGreaterThan(1700);
		expect(s.verticalFt).toBeLessThan(1900);
		expect(s.date).toBe('2026-12-12');
		expect(s.topMph).toBeGreaterThan(0);
	});
	it('splits a single long track by climb/descent', () => {
		const one = xml.replace(/<\/trkseg><trkseg>/g, '');
		const s = summarizeGpx(one);
		expect(s.runs).toBe(2);
		expect(s.lifts).toBe(2);
	});
});

describe('reorder', () => {
	const h = { a: 60, b: 60, c: 100, d: 60 };
	it('moves an item and clamps the target', () => {
		expect(moveItem(['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b']);
		expect(moveItem(['a', 'b', 'c'], 'a', 99)).toEqual(['b', 'c', 'a']);
		expect(moveItem(['a', 'b'], 'z', 0)).toEqual(['a', 'b']);
	});
	it('swaps only past a neighbor midpoint and keeps the row under the finger', () => {
		expect(dragStep(['a', 'b', 'c', 'd'], 'a', 30, h, 8)).toEqual({ order: ['a', 'b', 'c', 'd'], dy: 30 });
		expect(dragStep(['a', 'b', 'c', 'd'], 'a', 40, h, 8)).toEqual({ order: ['b', 'a', 'c', 'd'], dy: -28 });
	});
	it('handles a fast drag across several rows, both directions', () => {
		// past b (68) and c (108): 68 + 108 = 176, remaining 4
		expect(dragStep(['a', 'b', 'c', 'd'], 'a', 180, h, 8)).toEqual({ order: ['b', 'c', 'a', 'd'], dy: 4 });
		expect(dragStep(['a', 'b', 'c', 'd'], 'd', -180, h, 8)).toEqual({ order: ['a', 'd', 'b', 'c'], dy: -4 });
	});
	it('compares orders', () => {
		expect(sameOrder(['a', 'b'], ['a', 'b'])).toBe(true);
		expect(sameOrder(['a', 'b'], ['b', 'a'])).toBe(false);
	});
});
