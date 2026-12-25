import type { Ysws } from '$lib/types';

/**
 * ─────────────────────────────────────────────────────────────────
 *  THE YSWS LIST — edit this file to add/remove programs.
 *  TODO(nirvaan): replace the seeds below with the real list.
 * ─────────────────────────────────────────────────────────────────
 *
 *  - accepts: which project types the program takes
 *  - minHours: hours-logged threshold preview checks for
 *  - requiresJournal: adds a JOURNAL.md check (e.g. Highway-style)
 *  - shipsFromPreview: turns on the "ship to <ysws>" button
 *  - usesLapse: hours are tracked with lapse, so JOURNAL.md must carry the
 *    recording links (no listed program uses this yet)
 */
export const yswsPrograms: Ysws[] = [
	{
		id: 'crossroads',
		name: 'Crossroads',
		accepts: ['hardware', 'software'],
		minHours: 1,
		shipsFromPreview: true, // ← API details pending nirvaan's list
		notes: 'multi-program event; shipsFromPreview is a placeholder until the submission API is known'
	},
	{
		id: 'onboard',
		name: 'OnBoard',
		url: 'https://onboard.hackclub.com',
		accepts: ['hardware'],
		minHours: 1,
		requiresJournal: true
	},
	{
		id: 'highway',
		name: 'Highway',
		url: 'https://highway.hackclub.com',
		accepts: ['hardware'],
		minHours: 1,
		requiresJournal: true
	},
	{
		id: 'solder',
		name: 'Solder',
		url: 'https://solder.hackclub.com',
		accepts: ['hardware'],
		minHours: 1
	},
	{
		id: 'arcade',
		name: 'Arcade',
		accepts: ['software', 'hardware'],
		minHours: 5
	},
	{
		id: 'other',
		name: 'other / not sure yet',
		accepts: ['software', 'hardware'],
		minHours: 1
	}
];

export function findYsws(id: string | null): Ysws | null {
	if (!id) return null;
	return yswsPrograms.find((p) => p.id === id) ?? null;
}
