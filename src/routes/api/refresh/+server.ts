// "Refresh now": the client walks the plan one stage per request.
import { error } from '@sveltejs/kit';
import { fullRefreshPlan, runStage, STAGES, type Stage } from '#lib/server/ingest.ts';
import { getResorts } from '#lib/server/db.ts';

export async function GET() {
	const resorts = await getResorts();
	return Response.json({ plan: fullRefreshPlan(resorts.length) });
}

export async function POST({ request, url }) {
	const body = (await request.json().catch(() => ({}))) as { stage?: string; batch?: number };
	if (!body.stage || !(STAGES as readonly string[]).includes(body.stage)) error(400, 'Unknown stage');
	const result = await runStage(body.stage as Stage, Number(body.batch ?? 0), url.origin);
	return Response.json(result, { status: result.ok ? 200 : 502 });
}
