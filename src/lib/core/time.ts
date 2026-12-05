// Local-time helpers. Forecast hours are stored as naive local strings
// ("2026-12-01T05:00"), so arithmetic treats them as UTC to avoid host-timezone drift.

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function parseLocal(t: string): number {
	// "YYYY-MM-DD" or "YYYY-MM-DDTHH:MM"
	const [d, hm = '00:00'] = t.split('T');
	const [y, m, day] = d.split('-').map(Number);
	const [h, min] = hm.split(':').map(Number);
	return Date.UTC(y, m - 1, day, h || 0, min || 0);
}

export function fmtLocal(ms: number): string {
	const d = new Date(ms);
	const p = (n: number) => String(n).padStart(2, '0');
	return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:00`;
}

export function addHours(t: string, h: number): string {
	return fmtLocal(parseLocal(t) + h * 3600_000);
}

export function addDays(date: string, n: number): string {
	return fmtLocal(parseLocal(date) + n * 86400_000).slice(0, 10);
}

export function hoursBetween(a: string, b: string): number {
	return Math.round((parseLocal(b) - parseLocal(a)) / 3600_000);
}

/** Current local hour in a timezone, "YYYY-MM-DDTHH:00". */
// Building an Intl.DateTimeFormat is slow (tens of µs); the NWS stage converts ~200 hours per run
// on a 10 ms CPU budget, so keep one per time zone.
const FORMATS = new Map<string, Intl.DateTimeFormat>();
function hourFormat(tz: string): Intl.DateTimeFormat {
	let f = FORMATS.get(tz);
	if (!f) {
		f = new Intl.DateTimeFormat('en-CA', {
			timeZone: tz,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			hourCycle: 'h23'
		});
		FORMATS.set(tz, f);
	}
	return f;
}

export function nowLocalHour(tz: string, now: Date = new Date()): string {
	const parts = hourFormat(tz).formatToParts(now);
	const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
	return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:00`;
}

/** Minutes after midnight, now, in a timezone (for "leave now" times). */
export function nowLocalMinutes(tz: string, now: Date = new Date()): number {
	const parts = hourFormat(tz).formatToParts(now);
	const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
	return get('hour') * 60 + get('minute');
}

export function todayLocal(tz: string, now: Date = new Date()): string {
	return nowLocalHour(tz, now).slice(0, 10);
}

export function dow(date: string): number {
	return new Date(parseLocal(date)).getUTCDay();
}

export function dayName(date: string, long = false): string {
	return (long ? DOW_LONG : DOW)[dow(date)];
}

export function shortDate(date: string): string {
	const d = new Date(parseLocal(date));
	return `${DOW[d.getUTCDay()]} ${MON[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function monthDay(date: string): string {
	const d = new Date(parseLocal(date));
	return `${MON[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** "Today", "Tomorrow", or weekday name relative to `today`. */
export function relDay(date: string, today: string, long = true): string {
	const diff = Math.round((parseLocal(date) - parseLocal(today)) / 86400_000);
	if (diff === 0) return 'Today';
	if (diff === 1) return 'Tomorrow';
	if (diff === -1) return 'Yesterday';
	return dayName(date, long);
}

export function fmtDrive(min: number): string {
	const h = Math.floor(min / 60);
	const m = Math.round(min % 60);
	if (h === 0) return `${m} m`;
	return `${h} h ${String(m).padStart(2, '0')} m`;
}

export function hourLabel(t: string): string {
	const h = Number(t.slice(11, 13));
	if (h === 0) return '12a';
	if (h === 12) return '12p';
	return h < 12 ? `${h}a` : `${h - 12}p`;
}

// --- US holidays that crowd ski areas -------------------------------------

function nthWeekday(year: number, month: number, weekday: number, n: number): string {
	// month 0-based; n>=1, or -1 for last
	if (n > 0) {
		const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
		const day = 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
		return fmtLocal(Date.UTC(year, month, day)).slice(0, 10);
	}
	const last = new Date(Date.UTC(year, month + 1, 0));
	const day = last.getUTCDate() - ((last.getUTCDay() - weekday + 7) % 7);
	return fmtLocal(Date.UTC(year, month, day)).slice(0, 10);
}

export function isHoliday(date: string): boolean {
	const y = Number(date.slice(0, 4));
	const md = date.slice(5);
	// Christmas–New Year week
	if (md >= '12-20' || md <= '01-02') return true;
	const thanksgiving = nthWeekday(y, 10, 4, 4);
	if (date === thanksgiving || date === addDays(thanksgiving, 1)) return true;
	if (date === nthWeekday(y, 0, 1, 3)) return true; // MLK day
	if (date === nthWeekday(y, 1, 1, 3)) return true; // Presidents' Day
	return false;
}

export type DayType = 'holiday' | 'weekend' | 'shoulder' | 'midweek';

export function dayType(date: string): DayType {
	if (isHoliday(date)) return 'holiday';
	const d = dow(date);
	if (d === 0 || d === 6) return 'weekend';
	if (d === 1 || d === 5) return 'shoulder';
	return 'midweek';
}

/**
 * The coming Saturday and Sunday. Today counts until ~10 am, so on a Saturday
 * afternoon this is just Sunday, and on a Sunday afternoon it's next weekend.
 */
export function weekendDates(nowHour: string, days: { date: string }[]): string[] {
	const today = nowHour.slice(0, 10);
	const hour = Number(nowHour.slice(11, 13));
	const dates = days.map((d) => d.date).filter((d) => d > today || (d === today && hour < 10));
	const i = dates.findIndex((d) => dow(d) === 6 || dow(d) === 0);
	if (i < 0) return [];
	return dow(dates[i]) === 6 ? dates.slice(i, i + 2).filter((d) => dow(d) === 0 || dow(d) === 6) : [dates[i]];
}

/** Today stays on the resort page's leave times, and as a weekend day, until noon: there's still time to go. */
export const TODAY_UNTIL_HOUR = 12;

/**
 * The weekend days you can look at one at a time: `weekendDates`, plus today on a Saturday
 * until noon (after 10 am the weekend pick only counts Sunday, but you may still want today).
 */
export function weekendDays(nowHour: string, days: { date: string }[]): string[] {
	const today = nowHour.slice(0, 10);
	const dates = weekendDates(nowHour, days);
	const satToday = dow(today) === 6 && Number(nowHour.slice(11, 13)) < TODAY_UNTIL_HOUR && days.some((d) => d.date === today);
	return satToday && !dates.includes(today) ? [today, ...dates] : dates;
}
