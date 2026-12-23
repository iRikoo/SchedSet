<script lang="ts">
	import type { StyleColors } from './styles.ts';
	import type { Box, LayoutResult, TextLine } from './types.ts';

	let { layout, colors, label }: { layout: LayoutResult; colors: StyleColors; label: string } =
		$props();

	// Presentation attributes only: a saved copy of this drawing has no stylesheet to go with it
	const FONTS = "'Gabarito Variable', Gabarito, 'Trebuchet MS', sans-serif";

	/** Line weight that looks the same on a phone screen and on paper */
	let stroke = $derived(Math.min(layout.width, layout.height) / 540);
	let boxes = $derived([...layout.boxes, ...(layout.noSetTime?.boxes ?? [])]);

	const radius = (box: Box) => Math.min(stroke * 8, box.width / 6, box.height / 4);
</script>

{#snippet words(line: TextLine, fill: string)}
	<text
		x={line.x}
		y={line.y}
		font-size={line.size}
		font-weight={line.weight}
		text-anchor={line.anchor}
		{fill}
	>
		{line.text}
	</text>
{/snippet}

<svg
	xmlns="http://www.w3.org/2000/svg"
	width={layout.width}
	height={layout.height}
	viewBox="0 0 {layout.width} {layout.height}"
	role="img"
	aria-label={label}
>
	<rect width={layout.width} height={layout.height} fill={colors.background} />
	<g font-family={FONTS}>
		<g stroke={colors.line} stroke-width={stroke}>
			{#each layout.hours as hour (hour.y)}
				<line x1={layout.grid.x} y1={hour.y} x2={layout.grid.x + layout.grid.width} y2={hour.y} />
			{/each}
		</g>

		{#if layout.title}
			{@render words(layout.title, colors.text)}
		{/if}
		{#each layout.days as day (day.day)}
			{@render words(day.label, colors.text)}
		{/each}
		{#each layout.hours as hour (hour.y)}
			{@render words(hour.label, colors.muted)}
		{/each}
		{#if layout.noSetTime}
			{@render words(layout.noSetTime.heading, colors.muted)}
		{/if}

		{#each boxes as box (`${box.meetingId} ${box.day}`)}
			{const slot = $derived(colors.slots[box.colorSlot]!)}
			<g>
				<!-- The background-colored outline parts classes that follow each other without a break,
				     while each block keeps its true height -->
				<rect
					x={box.x}
					y={box.y}
					width={box.width}
					height={box.height}
					rx={radius(box)}
					fill={slot.fill}
					stroke={colors.background}
					stroke-width={stroke * 2}
				/>
				{#each box.lines as line (line.y)}
					{@render words(line, line.weight === 700 ? slot.code : slot.text)}
				{/each}
			</g>
		{/each}
	</g>
</svg>
