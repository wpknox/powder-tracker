import { env } from 'cloudflare:workers';

export const AUTH_COOKIE = 'pt_auth';

export async function passcodeToken(passcode: string): Promise<string> {
	const data = new TextEncoder().encode(`powder-tracker:${passcode}`);
	const hash = await crypto.subtle.digest('SHA-256', data);
	return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Passcode protection is on only when the APP_PASSCODE secret is set. */
export const passcode = () => (env.APP_PASSCODE ?? '').trim();
