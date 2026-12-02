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
			/** Strava API app (strava.com/settings/api), for syncing ski days. Optional. */
			STRAVA_CLIENT_ID?: string;
			STRAVA_CLIENT_SECRET?: string;
		}
	}
	var __powderCronToken: string | undefined;
}

export {};
