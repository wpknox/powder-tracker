// Lint = SonarJS rules (the same engine as the SonarQube for IDE extension) + TypeScript + Svelte.
// Run: npm run lint
import globals from 'globals';
import tseslint from 'typescript-eslint';
import svelte from 'eslint-plugin-svelte';
import sonarjs from 'eslint-plugin-sonarjs';

export default tseslint.config(
	{ ignores: ['.svelte-kit/', 'build/', 'node_modules/', '.wrangler/', '.playwright-mcp/'] },
	...tseslint.configs.recommended,
	...svelte.configs['flat/recommended'],
	sonarjs.configs.recommended,
	{
		languageOptions: {
			globals: { ...globals.browser, ...globals.node, ...globals.serviceworker },
			parserOptions: {
				projectService: true,
				extraFileExtensions: ['.svelte'],
				tsconfigRootDir: import.meta.dirname
			}
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts'],
		languageOptions: { parserOptions: { parser: tseslint.parser } },
		rules: {
			// False positive: `{@render snippet()}` is Svelte markup, not a use of a return value.
			'sonarjs/no-use-of-empty-return-value': 'off'
		}
	},
	{
		// The service worker is outside tsconfig (it has its own lib), so lint it without type info.
		files: ['**/*.js', '**/*.mjs', 'src/service-worker.ts'],
		...tseslint.configs.disableTypeChecked
	}
);
