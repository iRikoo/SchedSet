/** Where the page is open. Decides how a file can be saved. */
export interface Place {
	os: 'android' | 'ios' | 'other';
	/** The app whose built-in browser this is, or null in a normal one */
	app: 'Messenger' | 'Facebook' | null;
}

export function readPlace(userAgent: string, touchPoints: number): Place {
	// iPads say they are Macs, but no Mac has a touch screen
	const ios =
		/iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1);
	const os = /Android/i.test(userAgent) ? 'android' : ios ? 'ios' : 'other';

	let app: Place['app'] = null;
	if (/\bFB[\w_]+\/Messenger|MessengerForiOS|Orca-Android/i.test(userAgent)) app = 'Messenger';
	else if (/\bFBAN\/|\bFBAV\/|\bFB_IAB\//i.test(userAgent)) app = 'Facebook';
	return { os, app };
}

/**
 * A link that leaves the app for the phone's own browser. `data` is what encodeShare() made of the
 * classes. Without it only the page's address goes, and the classes stay behind.
 */
export function browserLink(
	os: Place['os'],
	address: string,
	data: string | null = null
): string | null {
	const { protocol, host, pathname } = new URL(address);
	const scheme = protocol.slice(0, -1);
	const page = `${host}${pathname}${data ? `#${data}` : ''}`;
	if (os === 'android') return `intent://${page}#Intent;scheme=${scheme};end`;
	if (os === 'ios') return `x-safari-${scheme}://${page}`;
	return null;
}
