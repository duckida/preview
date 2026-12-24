import adapter from '@sveltejs/adapter-vercel';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	kit: {
		adapter: adapter({
			// vercel node runtime (local build box runs node 24)
			runtime: 'nodejs22.x',
			maxDuration: 60,
			memory: 1024
		})
	}
};

export default config;
