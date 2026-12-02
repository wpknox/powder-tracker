// Suggest a resort's snow-ratio tune (`ratio_adj`) from how its forecasts did against SNOTEL.
// SNOTEL sits near, not at, the resort and settles between readings, so this is damped, needs
// several storms, and is offered as a suggestion on Organize rather than applied on its own.

export interface StormPair {
	date: string;
	/** What the forecast said the day before (lead 1), calendar-day snow, inches. */
	forecast: number;
	/** SNOTEL new snow that day, inches. */
	measured: number;
}

export interface RatioSuggestion {
	suggested: number;
	storms: number;
	/** Median measured ÷ forecast: above 1, the forecast ran low. */
	bias: number;
}

export const TUNE = { minStorms: 4, minStormIn: 2, minChange: 0.1 };

const median = (xs: number[]) => {
	const s = [...xs].sort((a, b) => a - b);
	const m = Math.floor(s.length / 2);
	return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function suggestRatio(current: number, pairs: StormPair[]): RatioSuggestion | null {
	const storms = pairs.filter((p) => Math.max(p.forecast, p.measured) >= TUNE.minStormIn && p.forecast >= 0.5);
	if (storms.length < TUNE.minStorms) return null;
	const bias = median(storms.map((p) => Math.min(3, Math.max(0.3, p.measured / p.forecast))));
	// Move halfway (in log terms) toward what the storms say, in 0.05 steps, within the editor's limits.
	const raw = Math.min(2, Math.max(0.5, current * Math.sqrt(bias)));
	const suggested = Math.round(raw * 20) / 20;
	if (Math.abs(suggested - current) < TUNE.minChange) return null;
	return { suggested, storms: storms.length, bias: Math.round(bias * 100) / 100 };
}
