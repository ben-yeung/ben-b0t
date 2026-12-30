const TIMEOUT_MS = 10000;

// GETs a JSON API. Throws on timeouts and non-2xx responses.
async function getJson(url, params = {}, headers = {}) {
	const target = new URL(url);
	for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value);
	const res = await fetch(target, {
		headers: { Accept: "application/json", "User-Agent": "discord-bot/1.0", ...headers },
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
	if (!res.ok) throw new Error(`${target.hostname} responded with HTTP ${res.status}`);
	return res.json();
}

module.exports = { getJson };
