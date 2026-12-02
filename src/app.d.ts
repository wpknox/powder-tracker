// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			role: import('#lib/core/access.ts').Role;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
	namespace Cloudflare {
		interface Env {
			DB: D1Database;
			/** Owner passcode, 12+ characters. Required when deployed: without it the app refuses to serve. */
			APP_PASSCODE?: string;
			/** Optional read-only passcode for friends, 12+ characters. */
			VIEWER_PASSCODE?: string;
		}
	}
	// eslint-disable-next-line no-var
	var __powderCronToken: string | undefined;
}

export {};
