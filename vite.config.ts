import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			// Naming the folder turns off the adapter's own Vercel mode. vercel.json points there instead.
			adapter: adapter({ pages: 'build' }),
			// 404.html is served for addresses of any depth, so its files need a full path
			paths: { relative: false },
			// Not "_app": browsers were told to keep that folder for a year, even a "not found" from the
			// middle of an update. Do not add such a rule to vercel.json, which cannot leave those out.
			appDir: 'app',
			// Nothing may load from, or be sent to, another site.
			csp: {
				mode: 'hash',
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'data:', 'blob:'],
					'font-src': ['self', 'data:'],
					'connect-src': ['self'],
					'worker-src': ['self'],
					'object-src': ['none'],
					'base-uri': ['self'],
					'form-action': ['self']
				}
			}
		})
	],
	// Tests run in Node, but the store needs the build of Svelte that browsers get
	resolve: mode === 'test' ? { conditions: ['browser'] } : undefined,
	test: {
		include: ['src/**/*.spec.ts'],
		environment: 'node',
		expect: { requireAssertions: true }
	}
}));
