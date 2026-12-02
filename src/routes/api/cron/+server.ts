// Called by the Worker's scheduled() handler (see scripts/add-cron.mjs) with a
// per-isolate token, so it can't be triggered from outside.
import { error } from '@sveltejs/kit';
import { runStage, stageForTime, STAGES, type Stage } from '#lib/server/ingest.ts';

export async function POST({ request, url }) {
	const token = globalThis.__powderCronToken;
	if (!token || request.headers.get('x-cron-token') !== token) error(403, 'Forbidden');
	const at = new Date(Number(url.searchParams.get('t')) || Date.now());
	let { stage, batch } = stageForTime(at, url.searchParams.get('cron') ?? '');
	const forced = url.searchParams.get('stage');
	if (forced && (STAGES as readonly string[]).includes(forced)) {
		stage = forced as Stage;
		batch = Number(url.searchParams.get('batch') ?? 0);
	}
	const origin = url.searchParams.get('origin') ?? '';
	const result = await runStage(stage, batch, origin);
	console.log(`[cron] ${result.stage}/${result.batch} ok=${result.ok} ${result.ms}ms ${result.error ?? ''}`);
	return Response.json(result);
}
