const config = require("../config");
const { getJson } = require("./getJson");

const MAX_RESULTS = 50;

const isHttpUrl = (url) => typeof url === "string" && /^https?:\/\//i.test(url);

// Whole-web image search. https://api-dashboard.search.brave.com/documentation/services/image-search
async function searchBrave(query) {
	const data = await getJson(
		"https://api.search.brave.com/res/v1/images/search",
		{ q: query, count: MAX_RESULTS, safesearch: "strict" },
		{ "X-Subscription-Token": config.BRAVE_SEARCH_KEY },
	);
	// Prefer Brave's proxied copy: many sites block hotlinking of the original.
	return (data.results || []).map((r) => ({ title: r.title, url: r.thumbnail?.src || r.properties?.url, source: r.url }));
}

// Openly licensed images only, no key needed. Mature results are excluded by default.
async function searchOpenverse(query) {
	const data = await getJson("https://api.openverse.org/v1/images/", { q: query, page_size: 20 });
	return (data.results || []).map((r) => ({ title: r.title, url: r.url, source: r.foreign_landing_url }));
}

// Keeps only results Discord can display
function usableImages(results) {
	return results
		.filter((img) => isHttpUrl(img.url))
		// Discord rejects link buttons over 512 characters
		.map((img) => ({ ...img, source: [img.source, img.url].find((u) => isHttpUrl(u) && u.length <= 512) }))
		.filter((img) => img.source);
}

// Returns { provider, images: [{ title, url, source }] }. Uses Brave when a key is set, switching
// to Openverse if Brave fails (e.g. monthly limit reached). Throws only if Openverse fails too.
async function searchImages(query) {
	if (config.BRAVE_SEARCH_KEY) {
		try {
			return { provider: "Brave Search", images: usableImages(await searchBrave(query)) };
		} catch (error) {
			console.error("Brave image search failed, using Openverse instead:", error.message);
		}
	}
	return { provider: "Openverse", images: usableImages(await searchOpenverse(query)) };
}

module.exports = { searchImages };
