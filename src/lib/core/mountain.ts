// Plain-language reads of a day's wind and snow line, for cards and day details.
// Wind levels follow the idea of SNOW.fyi's lift-operations wind scale, set on gusts at the forecast
// elevation (upper mountain), where Colorado's exposed lifts (A-Basin's Lenawee, Loveland's Chair 9,
// Breck's T-bars, Winter Park's Panoramic) go on wind hold first.
import type { DaySummary } from './types';

export type WindLevel = 'calm' | 'breezy' | 'windy' | 'holds';

export function windLevel(gustMph: number | null): WindLevel | null {
	if (gustMph === null) return null;
	if (gustMph >= 55) return 'holds';
	if (gustMph >= 40) return 'windy';
	if (gustMph >= 25) return 'breezy';
	return 'calm';
}

export const WIND_TEXT: Record<WindLevel, string> = {
	calm: 'Light wind',
	breezy: 'Breezy, cold on the lifts',
	windy: 'Windy: exposed upper lifts may go on hold',
	holds: 'Wind holds likely on upper lifts'
};

/** Short tag for a card, only when wind could change the day. */
export function windTag(gustMph: number | null): string | null {
	const l = windLevel(gustMph);
	if (l === 'holds') return '💨 holds likely';
	if (l === 'windy') return '💨 windy';
	return null;
}

/**
 * Where the snow line sits on the mountain while it's snowing. `fzlFt` in a day summary is already
 * the snow level (freezing level − 1,000 ft) during precip.
 */
export function snowLine(day: Pick<DaySummary, 'fzlFt' | 'snow'>, baseFt: number, summitFt: number): string | null {
	if (day.fzlFt === null || day.snow < 0.5) return null;
	if (day.fzlFt <= baseFt) return 'Snow to the base';
	if (day.fzlFt >= summitFt) return 'Rain or mix to the summit';
	return `Rain or mix below ${(Math.round(day.fzlFt / 100) * 100).toLocaleString('en-US')} ft`;
}
