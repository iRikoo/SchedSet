/**
 * Movement for the class list. The page is always changed first and only then looks like it moves, so
 * fields, focus and scrolling never wait for an animation.
 */

const TIMING = { duration: 240, easing: 'cubic-bezier(0.2, 0, 0, 1)' };
/** Marks our own animations, so that a new one can take over from one still running */
const ID = 'list-motion';

/** The editor holds other lists too, such as lines that were not read */
const LIST = 'ul.classes';

const nothing = () => {};
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function play(el: Element, frames: Keyframe[]) {
	el.animate(frames, { ...TIMING, id: ID });
}

function stop(el: Element) {
	for (const animation of el.getAnimations()) if (animation.id === ID) animation.cancel();
}

/**
 * Notes where the list's items are. Call the result once the list has changed: items that moved slide
 * over from their old place, and new ones rise in. Nothing is scaled, because that would make the
 * buttons on a card smaller to tap.
 */
export function holdPlaces(root: HTMLElement | undefined): () => void {
	if (!root || calm()) return nothing;
	const items = () => [...root.querySelectorAll(`${LIST} > li`)];
	// Counted from the top of the list, so scrolling in between doesn't look like a move
	const top = (el: Element) => el.getBoundingClientRect().top - root.getBoundingClientRect().top;

	const list = root.querySelector(LIST);
	const height = list?.getBoundingClientRect().height ?? 0;
	const before = new Map(items().map((item) => [item, top(item)]));
	for (const el of [list, ...before.keys()]) if (el) stop(el);

	return () => {
		const now = items().map((item) => ({ item, from: before.get(item), to: top(item) }));
		const end = list?.isConnected ? list.getBoundingClientRect().height : height;

		// Brings up what is below the list. Never on the way down: a page that starts out shorter
		// than it ends would lose its scroll position.
		if (list && end < height - 1) play(list, [{ height: `${height}px` }, { height: `${end}px` }]);
		for (const { item, from, to } of now) {
			if (from === undefined) {
				play(item, [
					{ opacity: 0, transform: 'translateY(8px)' },
					{ opacity: 1, transform: 'none' }
				]);
			} else if (Math.abs(from - to) > 1) {
				play(item, [{ transform: `translateY(${from - to}px)` }, { transform: 'none' }]);
			}
		}
	};
}

/** Notes how tall the cards are. Call the result once one has opened or closed to grow or shrink it. */
export function holdHeights(root: HTMLElement | undefined): () => void {
	if (!root || calm()) return nothing;
	const before = [...root.querySelectorAll(`${LIST} > li > article`)].map((card) => ({
		card,
		from: card.getBoundingClientRect().height
	}));
	for (const { card } of before) stop(card);

	return () => {
		const now = before.map(({ card, from }) => ({
			card,
			from,
			to: card.getBoundingClientRect().height
		}));
		for (const { card, from, to } of now) {
			if (Math.abs(from - to) <= 1) continue;
			play(card, [
				{ height: `${from}px`, overflow: 'clip' },
				{ height: `${to}px`, overflow: 'clip' }
			]);
		}
	};
}

/** Moves the focus to a part of the page, and slides the page there */
export function goTo(el: HTMLElement | null | undefined, block: ScrollLogicalPosition = 'start') {
	el?.focus({ preventScroll: true });
	el?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block });
}
