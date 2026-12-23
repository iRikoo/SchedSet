/** 780 becomes "13:00". Midnight at the end of the day is "00:00", since inputs stop at 23:59. */
export function toInputValue(minutes: number | null): string {
	if (minutes === null) return '';
	const inDay = minutes % 1440;
	const two = (n: number) => String(n).padStart(2, '0');
	return `${two(Math.floor(inDay / 60))}:${two(inDay % 60)}`;
}

/** A half-filled time input reports '', which must read as missing */
export function fromInputValue(value: string, field: 'start' | 'end'): number | null {
	const match = /^([01]\d|2[0-3]):([0-5]\d)(:[\d.]+)?$/.exec(value);
	if (!match) return null;
	const minutes = Number(match[1]) * 60 + Number(match[2]);
	// Nothing ends at the very start of a day, so this means the midnight after it
	return minutes === 0 && field === 'end' ? 1440 : minutes;
}
