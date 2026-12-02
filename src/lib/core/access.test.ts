import { describe, expect, it } from 'vitest';
import { access, roleFor, routePath, safeNext } from './access';

describe('access', () => {
	it('lets anyone reach the login page and cron hook', () => {
		expect(access('/login', 'POST', 'none')).toBe('allow');
		expect(access('/api/cron', 'POST', 'none')).toBe('allow');
		expect(access('/manifest.webmanifest', 'GET', 'none')).toBe('allow');
	});
	it('sends strangers to login, and refuses them the API', () => {
		expect(access('/', 'GET', 'none')).toBe('login');
		expect(access('/alerts', 'GET', 'none')).toBe('login');
		expect(access('/api/refresh', 'POST', 'none')).toBe('unauthorized');
		expect(access('/loginx', 'GET', 'none')).toBe('login');
	});
	it('lets the owner do everything', () => {
		for (const p of ['/', '/alerts', '/manage', '/days', '/saved', '/api/refresh'])
			expect(access(p, 'POST', 'owner')).toBe('allow');
	});
	it('lets a viewer read forecasts only', () => {
		for (const p of ['/', '/__data.json', '/resort/vail', '/resort/vail/__data.json', '/obs', '/help', '/roads', '/glance'])
			expect(access(p, 'GET', 'viewer')).toBe('allow');
	});
	it('keeps viewers out of personal pages and away from changes', () => {
		for (const p of ['/alerts', '/days', '/saved', '/manage', '/alerts/__data.json', '/api/refresh'])
			expect(access(p, 'GET', 'viewer')).toBe('forbidden');
		expect(access('/', 'POST', 'viewer')).toBe('forbidden'); // ?/pin
		expect(access('/resort/vail', 'POST', 'viewer')).toBe('forbidden');
		expect(access('/api/refresh', 'POST', 'viewer')).toBe('forbidden');
		expect(access('/resortx', 'GET', 'viewer')).toBe('forbidden');
	});
	it('lets a friend read what a viewer can, and change only their own settings', () => {
		for (const p of ['/', '/resort/vail', '/roads', '/glance', '/me', '/me/__data.json']) expect(access(p, 'GET', 'friend')).toBe('allow');
		expect(access('/me', 'POST', 'friend')).toBe('allow');
		for (const p of ['/alerts', '/days', '/saved', '/manage', '/friends']) expect(access(p, 'GET', 'friend')).toBe('forbidden');
		expect(access('/', 'POST', 'friend')).toBe('forbidden');
		expect(access('/mex', 'POST', 'friend')).toBe('forbidden');
		expect(access('/me', 'GET', 'viewer')).toBe('forbidden');
		expect(access('/friends', 'POST', 'owner')).toBe('allow');
	});
	it('normalizes data requests', () => {
		expect(routePath('/__data.json')).toBe('/');
		expect(routePath('/obs/__data.json')).toBe('/obs');
	});
});

describe('roleFor', () => {
	const OWNER = 'correct-horse-battery';
	const VIEW = 'friends-of-powder';
	it('matches the owner and viewer codes', () => {
		expect(roleFor(OWNER, OWNER, VIEW)).toBe('owner');
		expect(roleFor(VIEW, OWNER, VIEW)).toBe('viewer');
		expect(roleFor('nope-nope-nope', OWNER, VIEW)).toBe('none');
	});
	it('refuses unset or short codes', () => {
		expect(roleFor('', '', '')).toBe('none');
		expect(roleFor('short', 'short', '')).toBe('none');
		expect(roleFor(OWNER, OWNER, '')).toBe('owner');
	});
	it('a viewer code equal to the owner code grants owner, never less', () => {
		expect(roleFor(OWNER, OWNER, OWNER)).toBe('owner');
	});
});

describe('safeNext', () => {
	it('keeps paths on this site and drops everything else', () => {
		expect(safeNext('/resort/vail?x=1')).toBe('/resort/vail?x=1');
		expect(safeNext(null)).toBe('/');
		expect(safeNext('https://evil.example')).toBe('/');
		expect(safeNext('//evil.example')).toBe('/');
		expect(safeNext('/\\evil.example')).toBe('/');
	});
});
