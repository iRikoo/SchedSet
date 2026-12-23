let down = $state(false);

/**
 * Whether a tap or click is in progress. Leaving a field saves it, which can add or remove a hint
 * and move the button being pressed out from under the finger. Hints wait until the press is over.
 */
export const press = {
	get down() {
		return down;
	}
};

/** Starts watching, and returns the function that stops */
export function watchPress(): () => void {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const start = () => {
		clearTimeout(timer);
		down = true;
	};
	const end = () => {
		clearTimeout(timer);
		// The click itself comes just after the press ends
		timer = setTimeout(() => (down = false));
	};
	// Fields leaving focus are heard here too, and they don't end a press
	const leave = (event: Event) => event.target === window && end();
	// Phones send the mouse events after the touch is over, and that is when the field is left
	const events = [
		['pointerdown', start],
		['mousedown', start],
		['pointerup', end],
		['pointercancel', end],
		['mouseup', end],
		['blur', leave]
	] as const;
	for (const [name, run] of events) window.addEventListener(name, run, true);
	return () => {
		for (const [name, run] of events) window.removeEventListener(name, run, true);
		clearTimeout(timer);
		down = false;
	};
}
