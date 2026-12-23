import { readable } from 'svelte/store';

export const themeChoices = ['light', 'dark', 'system'] as const;
export type ThemeChoice = (typeof themeChoices)[number];

/**
 * The visitor's current choice, for components to read. Saving and applying it happens in
 * static/theme.js, which works before (and without) the app.
 */
export const theme = readable<ThemeChoice>('system', (set) => {
	if (typeof document === 'undefined') return;
	const update = () => set(document.documentElement.dataset.themeChoice as ThemeChoice);
	update();
	document.addEventListener('themechange', update);
	return () => document.removeEventListener('themechange', update);
});
