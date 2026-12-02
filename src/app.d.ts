// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			authed: boolean;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
	namespace Cloudflare {
		interface Env {
			DB: D1Database;
			/** Optional: set with `wrangler secret put APP_PASSCODE` to require a passcode. */
			APP_PASSCODE?: string;
		}
	}
	// eslint-disable-next-line no-var
	var __powderCronToken: string | undefined;
}

export {};
