import { describe, expect, it } from 'vitest';
import { browserLink, readPlace } from './place.ts';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 Chrome/131.0.0.0';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe('readPlace', () => {
	it.each([
		['iPhone Safari', `${IPHONE} Version/26.3 Mobile/15E148 Safari/604.1`, 5, 'ios', null],
		['Android Chrome', `${ANDROID} Mobile Safari/537.36`, 5, 'android', null],
		['a Mac', MAC, 0, 'other', null],
		['an iPad that says it is a Mac', MAC, 5, 'ios', null],
		[
			'a Windows touch laptop',
			'Mozilla/5.0 (Windows NT 10.0; Win64) Chrome/131',
			10,
			'other',
			null
		],
		[
			'Messenger on iPhone',
			`${IPHONE} Mobile/15E148 [FBAN/MessengerForiOS;FBAV/480.0]`,
			5,
			'ios',
			'Messenger'
		],
		[
			'Messenger on Android',
			`${ANDROID} Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/480.0;]`,
			5,
			'android',
			'Messenger'
		],
		['Facebook on iPhone', `${IPHONE} Mobile/15E148 [FBAN/FBIOS;FBAV/490.0]`, 5, 'ios', 'Facebook'],
		[
			'Facebook on Android',
			`${ANDROID} Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0;]`,
			5,
			'android',
			'Facebook'
		]
	] as const)('knows %s', (_, userAgent, touchPoints, os, app) => {
		expect(readPlace(userAgent, touchPoints)).toEqual({ os, app });
	});
});

describe('browserLink', () => {
	const address = 'https://example.com/?fbclid=abc#s=1.data';

	it('opens only the page address', () => {
		expect(browserLink('android', address)).toBe('intent://example.com/#Intent;scheme=https;end');
		expect(browserLink('ios', address)).toBe('x-safari-https://example.com/');
	});

	it('carries the classes when it is given them', () => {
		expect(browserLink('android', address, 's=1.ab.cd')).toBe(
			'intent://example.com/#s=1.ab.cd#Intent;scheme=https;end'
		);
		expect(browserLink('ios', address, 's=1.ab.cd')).toBe(
			'x-safari-https://example.com/#s=1.ab.cd'
		);
	});

	it('has nothing to offer on a computer', () => {
		expect(browserLink('other', address)).toBeNull();
	});
});
