// adapter-cloudflare builds a fetch-only Worker. This wraps it with a
// scheduled() handler so the cron trigger in wrangler.jsonc drives the ingest,
// and points the generated wrangler.json at the wrapper.
import fs from 'node:fs';
import path from 'node:path';

const dir = '.svelte-kit/cloudflare/worker';
const configPath = path.join(dir, 'wrangler.json');
if (!fs.existsSync(configPath)) {
	console.error(`add-cron: ${configPath} not found — run vite build first`);
	process.exit(1);
}

fs.writeFileSync(
	path.join(dir, 'entry.js'),
	`import app from './index.js';

export default {
	...app,
	fetch: (req, env, ctx) => app.fetch(req, env, ctx),
	async scheduled(controller, env, ctx) {
		// A token that only this isolate knows, so /api/cron can't be called from outside.
		globalThis.__powderCronToken ??= crypto.randomUUID();
		const url = 'https://cron.internal/api/cron?t=' + controller.scheduledTime + '&cron=' + encodeURIComponent(controller.cron);
		const res = await app.fetch(
			new Request(url, {
				method: 'POST',
				// same-origin, so SvelteKit's CSRF check lets the internal POST through
				headers: { 'x-cron-token': globalThis.__powderCronToken, origin: 'https://cron.internal', 'content-type': 'application/json' }
			}),
			env,
			ctx
		);
		if (!res.ok) console.error('[cron] ' + res.status + ' ' + (await res.text()).slice(0, 300));
	}
};
`
);

const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
config.main = 'entry.js';
fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
console.log(`add-cron: wrapped Worker with scheduled() (crons: ${JSON.stringify(config.triggers?.crons ?? [])})`);
