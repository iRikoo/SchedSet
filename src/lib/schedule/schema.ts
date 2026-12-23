import { z } from 'zod';
import type { Day, Meeting, PreviousSchedule, SavedState } from './types.ts';

// Zod speeds itself up with new Function(), which the security policy blocks
z.config({ jitless: true });

/**
 * The most characters or items allowed. Data over a limit fails the check, and a saved schedule that
 * fails is dropped on the next visit, so the store checks before saving as well as after loading.
 */
export const LIMITS = {
	meetings: 60,
	code: 20,
	name: 80,
	room: 40,
	raw: 40,
	label: 40,
	id: 64,
	flags: 20,
	options: 10
} as const;

export const COLOR_SLOTS = 12;

const start = z.int().min(0).max(1439);
const end = z.int().min(1).max(1440);
const room = z.string().max(LIMITS.room);

export const daysSchema = z
	.array(z.int().min(0).max(6) as unknown as z.ZodType<Day>)
	.min(1)
	.refine((days) => days.every((day, i) => i === 0 || day > days[i - 1]!), {
		error: 'Days must run from Monday to Sunday without repeats'
	});

const flagSchema = z.strictObject({
	kind: z.enum([
		'missing-ampm',
		'ambiguous-day',
		'suspect-time',
		'suspect-code',
		'unread',
		'pairing',
		'unclear'
	]),
	field: z.enum(['code', 'type', 'days', 'start', 'end', 'room']),
	raw: z.string().max(LIMITS.raw).optional(),
	options: z
		.array(
			z
				.strictObject({
					code: z.string().min(1).max(LIMITS.code).optional(),
					days: daysSchema.nullable().optional(),
					start: start.nullable().optional(),
					end: end.nullable().optional(),
					room: room.optional()
				})
				.refine((option) => Object.keys(option).length > 0, {
					error: 'An option must change something'
				})
		)
		.max(LIMITS.options)
		.optional(),
	confirmed: z.literal(true).optional()
});

/** Also accepts half-finished classes, because work in progress is saved too. validate() judges those. */
export const meetingSchema: z.ZodType<Meeting> = z
	.strictObject({
		id: z.string().min(1).max(LIMITS.id),
		code: z.string().max(LIMITS.code),
		name: z.string().max(LIMITS.name).optional(),
		type: z.enum(['lec', 'lab']).optional(),
		days: daysSchema.nullable(),
		start: start.nullable(),
		end: end.nullable(),
		room: room.optional(),
		noSetTime: z.literal(true).optional(),
		flags: z.array(flagSchema).max(LIMITS.flags)
	})
	.refine((m) => !m.noSetTime || (m.days === null && m.start === null && m.end === null), {
		error: 'A class with no set time cannot have days or times'
	});

export const savedStateSchema: z.ZodType<SavedState> = z.strictObject({
	version: z.literal(1),
	meetings: z
		.array(meetingSchema)
		.max(LIMITS.meetings)
		.refine((list) => new Set(list.map((m) => m.id)).size === list.length, {
			error: 'Two classes share an id'
		}),
	colors: z.record(
		z.string().max(LIMITS.code),
		z
			.int()
			.min(0)
			.max(COLOR_SLOTS - 1)
	),
	style: z.enum(['minimal', 'colorful', 'dark']),
	label: z.string().max(LIMITS.label),
	unreadCount: z.int().min(0),
	confirmedKey: z.string().nullable()
});

export const previousSchema: z.ZodType<PreviousSchedule> = z.strictObject({
	state: savedStateSchema,
	opened: z.string()
});
