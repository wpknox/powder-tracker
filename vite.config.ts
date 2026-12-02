import { sveltekit } from '@sveltejs/kit/vite';
import adapter from '@sveltejs/adapter-cloudflare';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
	plugins: mode === 'test' ? [] : [sveltekit({ adapter: adapter() })],
	test: {
		include: ['src/**/*.test.ts']
	}
}));
