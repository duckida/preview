import type { Handle } from '@sveltejs/kit';

export const handle: Handle = async ({ event, resolve }) => {
	const token = event.cookies.get('pv_hk');
	if (token) event.locals.hackatimeToken = token;
	event.locals.hackatimeUser = undefined;
	return resolve(event);
};
