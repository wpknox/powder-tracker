import { getSettings } from '#lib/server/db.ts';
import { fmtClock, parseClock } from '#lib/core/drive.ts';

// Only the settings the answers quote, so the FAQ matches what the app actually does.
export async function load() {
	const s = await getSettings();
	return {
		perHour: s.inchesPerDriveHour,
		alertForecastIn: s.alertForecastIn,
		alertForecastLowIn: s.alertForecastLowIn,
		alertObsIn: s.alertObsIn,
		home: s.homeLabel,
		arriveBy: fmtClock(parseClock(s.arriveBy)),
		leaveResortAt: fmtClock(parseClock(s.leaveResortAt))
	};
}
