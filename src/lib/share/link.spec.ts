import { deflateSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { assignColors } from '../schedule/colors.ts';
import { overlapping, sevenDays, twelveSubjects } from '../schedule/fixtures.ts';
import { contentKey } from '../schedule/keys.ts';
import { savedStateSchema } from '../schedule/schema.ts';
import type { Meeting } from '../schedule/types.ts';
import { decodeShare, encodeShare, type Shared } from './link.ts';

const share = (meetings: Meeting[], more: Partial<Shared> = {}): Shared => ({
	meetings,
	colors: assignColors({}, meetings),
	style: 'minimal',
	label: '',
	...more
});
const open = (link: string | null) => {
	const result = decodeShare(`#${link}`);
	if (result.state !== 'ok') throw new Error(`Did not open: ${JSON.stringify(result)}`);
	return result.shared;
};
const damaged = { state: 'bad', reason: 'damaged' };

/** The same as the real one, but willing to pack anything */
function pack(data: unknown) {
	const bytes = deflateSync(strToU8(JSON.stringify(data)));
	let crc = -1;
	for (const byte of bytes) {
		crc ^= byte;
		for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
	}
	const check = (~crc >>> 0).toString(16).padStart(8, '0');
	return `s=1.${Buffer.from(bytes).toString('base64url')}.${check}`;
}
const info = ['', 'minimal', null, null];
const good = ['IT 1', '', 0, 1, 480, 540, '', 0];

describe('version 1 links', () => {
	// A real link. Never change it: links like this one are in group chats for good.
	it('still opens a link made on 2026-12-23', () => {
		const shared = open(
			's=1.lY9BCoMwEEWvEmY9i4kttnRnxYUgpdRAF-Ii2AhCjJDEgsfqGXqxjlLouptZvf_m_6YBGaKozWhCNB4QuslOvp8toJut3U6LjJVK7EgyULp-8qOOw-REFsLsteuM0O7Blm72Q1wAJUrCw5HweCCEW0J7QGLNf5YEZYr7hDAltuRV8pUUVZGLTaJEYU0Xh6c5ce790tYEsYh64DGjDsyvinTHZVgDXGzNX2p13fL5XdUrQ7-tCOqc8eu2bT8.d01f2943'
		);
		expect(shared.label).toBe('1st Semester');
		expect(shared.style).toBe('colorful');
		expect(shared.colors).toEqual({ IT301: 0, ELEC1: 1, NSTP1: 2 });
		const { id, ...lecture } = shared.meetings[0]!;
		expect(id).not.toBe('');
		expect(lecture).toEqual({
			code: 'IT 301',
			name: 'Information Assurance and Security',
			type: 'lec',
			days: [1, 3],
			start: 780,
			end: 870,
			room: 'R204',
			flags: []
		});
		expect(shared.meetings.map((m) => m.name)).toContain('IT Elective: Señales y Sistemas');
		expect(shared.meetings.at(-1)).toMatchObject({ code: 'NSTP 1', noSetTime: true, days: null });
	});

	it('still opens the fullest one: 60 classes, the longest texts, midnight and the last color', () => {
		const shared = open(
			's=1.zdmtDsIwFEDhVyFXX9H7N4bGEgSKZJkgwbEgSHh_GrCIiYlzRVWbHPWlaadJTitHVO6310P0-V6W7zJrP379M33reeMRdR1Kc2xqmU3lsnJEzXqoHHfGymq_KkdWBbIqkVWFrBqQVXtk1YisOiCrrDGzmLobk3dj-m5M4I0pvDGJN6bxxkTemMo7U3mH3uGZyjtTeWcq70zlnam8M5V3pvLOVD6YygdT-YA-1TCVD6bywVQ-mMoHU_lgKh9M5ZOpfDKVT6byCX2RZyqfTOWTqXwylU-m8slUvpjKF1P5YipfTOUL-vHKVL6YyhdT-WIqXzjl5_kD.34765183'
		);
		expect(shared.meetings).toHaveLength(60);
		expect(shared.colors).toMatchObject({ [`X`.repeat(20)]: 11, C1: 0 });
		expect(shared.label).toBe('L'.repeat(40));
		for (const m of shared.meetings) {
			expect(m).toMatchObject({ type: 'lab', days: [0, 6], start: 480, end: 1440 });
			expect(m.name).toHaveLength(80);
			expect(m.room).toHaveLength(40);
		}
	});

	it.each([
		['12 subjects', twelveSubjects],
		['7 days', sevenDays],
		['overlaps', overlapping]
	])('brings back the same classes: %s', (_, meetings) => {
		const link = encodeShare(share(meetings, { label: 'BSIT 3A', style: 'dark' }));
		const shared = open(link);
		expect(contentKey(shared.meetings)).toBe(contentKey(meetings));
		expect(shared.colors).toEqual(assignColors({}, meetings));
		expect(shared).toMatchObject({ label: 'BSIT 3A', style: 'dark' });
		const saved = { version: 1, ...shared, unreadCount: 0, confirmedKey: null };
		expect(savedStateSchema.safeParse(saved).error).toBeUndefined();
	});

	it('stays short enough for a chat', () => {
		expect(encodeShare(share(twelveSubjects))!.length).toBeLessThan(800);
	});

	it('leaves out ids and doubts', () => {
		const flags = [{ kind: 'missing-ampm', field: 'start', raw: 'SECRET', confirmed: true }];
		const [first] = twelveSubjects;
		const shared = open(encodeShare(share([{ ...first!, flags } as Meeting])));
		expect(JSON.stringify(shared)).not.toContain('SECRET');
		expect(shared.meetings[0]!.id).not.toBe(first!.id);
	});

	it('is refused when it would be too long', () => {
		const long = Array.from({ length: 60 }, (_, i) => ({
			...sevenDays[0]!,
			id: `${i}`,
			code: `C ${i}`,
			name: Array.from({ length: 80 }, (_, j) =>
				String.fromCodePoint(0x4e00 + ((i * 977 + j * 7919) % 20000))
			).join('')
		}));
		expect(encodeShare(share(long))).toBeNull();
	});
});

describe('links that are not right', () => {
	const link = encodeShare(share(twelveSubjects))!;

	it('leaves other addresses alone', () => {
		for (const hash of ['', '#', '#save', '#season=1']) {
			expect(decodeShare(hash)).toEqual({ state: 'none' });
		}
	});

	it('notices when it was cut short or changed', () => {
		for (const length of [2, 4, 5, 100, link.length - 9, link.length - 1]) {
			expect(decodeShare(`#${link.slice(0, length)}`)).toEqual(damaged);
		}
		const at = 60;
		const other = link[at] === 'A' ? 'B' : 'A';
		expect(decodeShare(`#${link.slice(0, at)}${other}${link.slice(at + 1)}`)).toEqual(damaged);
		expect(decodeShare(`#${link.toLowerCase()}`)).toEqual(damaged);
	});

	it('opens with a mark from the message stuck to its end', () => {
		for (const end of ['.', ')', '&fbclid=abc']) {
			expect(decodeShare(`#${link}${end}`).state).toBe('ok');
		}
	});

	it('tells a newer link from a damaged one', () => {
		expect(decodeShare('#s=2.abc.def')).toEqual({ state: 'bad', reason: 'newer' });
	});

	it('refuses the whole link for one bad row', () => {
		expect(decodeShare(`#${pack([info, [good]])}`).state).toBe('ok');
		const bad: Record<string, unknown[]> = {
			'no code': ['', '', 0, 1, 480, 540, '', 0],
			'a code of hidden characters': ['\u202e\u0000', '', 0, 1, 480, 540, '', 0],
			'a long code': ['X'.repeat(21), '', 0, 1, 480, 540, '', 0],
			'an end before the start': ['IT 1', '', 0, 1, 540, 480, '', 0],
			'a time but no day': ['IT 1', '', 0, 0, 480, 540, '', 0],
			'a day but no time': ['IT 1', '', 0, 1, null, null, '', 0],
			'a day past Sunday': ['IT 1', '', 0, 128, 480, 540, '', 0],
			'a color that does not exist': ['IT 1', '', 0, 1, 480, 540, '', 12],
			'something extra': [...good, 1]
		};
		for (const [name, row] of Object.entries(bad)) {
			expect(decodeShare(`#${pack([info, [good, row]])}`), name).toEqual(damaged);
		}
		for (const data of [null, {}, [], [info], [info, []], [info, Array(61).fill(good)]]) {
			expect(decodeShare(`#${pack(data)}`)).toEqual(damaged);
		}
	});

	it('refuses a small link that unpacks into a huge one', () => {
		const bomb = pack([info, [['IT 1', 'A'.repeat(1_000_000), 0, 1, 480, 540, '', 0]]]);
		expect(bomb.length).toBeLessThan(8000);
		expect(decodeShare(`#${bomb}`)).toEqual(damaged);
		expect(decodeShare(`#s=1.${'A'.repeat(9000)}.00000000`)).toEqual(damaged);
	});

	it('takes out characters that hide or turn text around', () => {
		const row = ['IT\u202e 1', 'Net\u0007work', 0, 1, 480, 540, '\u2066R1', 0];
		const shared = open(pack([['\u200fMine', 'minimal', null, null], [row]]));
		expect(shared.meetings[0]).toMatchObject({ code: 'IT 1', name: 'Network', room: 'R1' });
		expect(shared.label).toBe('Mine');
	});

	it('accepts term dates, which a later version may fill in', () => {
		const dated = ['', 'minimal', '2027-01-11', '2027-05-28'];
		expect(decodeShare(`#${pack([dated, [good]])}`).state).toBe('ok');
	});
});
