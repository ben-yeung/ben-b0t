const { getJson } = require("./getJson");

// https://apidocs.cheapshark.com - free, no key, PC stores in US dollars. Its terms ask apps to send
// people to stores through its redirect links. We link to the stores directly instead, by choice.
const API = "https://www.cheapshark.com/api/1.0";
const STORES_TTL_MS = 24 * 60 * 60 * 1000;

// Store search pages by CheapShark store id. Stores missing here are shown without a link.
const STORE_SEARCH = {
	1: "https://store.steampowered.com/search/?term=",
	2: "https://www.gamersgate.com/games/?query=",
	3: "https://www.greenmangaming.com/search?query=",
	7: "https://www.gog.com/en/games?query=",
	13: "https://store.ubisoft.com/us/search?q=",
	15: "https://www.fanatical.com/en/search?search=",
	21: "https://www.wingamestore.com/search/?SearchWord=",
	23: "https://www.gamebillet.com/search?q=",
	25: "https://store.epicgames.com/en-US/browse?q=",
	27: "https://us.gamesplanet.com/search?query=",
	30: "https://www.indiegala.com/search/",
};

// Links to the game's own page on Steam, and to a search for it everywhere else
function storeUrl(storeID, { title, steamAppID }) {
	if (storeID === "1" && steamAppID) return `https://store.steampowered.com/app/${steamAppID}`;
	const search = STORE_SEARCH[storeID];
	if (!search) return null;
	const term = title.replace(/[™®©]/g, "").trim();
	return search + encodeURIComponent(term).replace(/[()']/g, (c) => `%${c.charCodeAt(0).toString(16)}`); // brackets would break markdown links
}

let storeCache = { names: null, expiresAt: 0 };

async function getStoreNames() {
	if (Date.now() >= storeCache.expiresAt) {
		const stores = await getJson(`${API}/stores`);
		storeCache = { names: Object.fromEntries(stores.map((s) => [s.storeID, s.storeName])), expiresAt: Date.now() + STORES_TTL_MS };
	}
	return storeCache.names;
}

// Short names the store search doesn't know. Each may be followed by a number, like "gta5".
const SHORT_NAMES = {
	__proto__: null,
	ac: "assassin's creed",
	bf: "battlefield",
	bg: "baldur's gate",
	cod: "call of duty",
	cs: "counter-strike",
	dmc: "devil may cry",
	ff: "final fantasy",
	gta: "grand theft auto",
	mgs: "metal gear solid",
	nfs: "need for speed",
	rdr: "red dead redemption",
	re: "resident evil",
	tlou: "the last of us",
};
const ROMAN = ["", "i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii", "xiii", "xiv", "xv", "xvi"];

function expandShortName(title) {
	const [, short, number = "", rest] = title.trim().match(/^([a-z]+?)\s*(\d+)?(?=\s|$)(.*)$/i) ?? [];
	const full = SHORT_NAMES[short?.toLowerCase()];
	return full ? `${full} ${number}${rest}`.replace(/\s+/g, " ").trim() : title.trim();
}

// Lowercase words without punctuation, with roman numerals as digits so "VI" and "6" match
function toWords(title) {
	const words = title.toLowerCase().replace(/['’™®©]/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];
	return words.map((word) => (ROMAN.includes(word) ? String(ROMAN.indexOf(word)) : word));
}

// Finds games by title, best matches first. The store search ignores numbers it can't find, so
// "Grand Theft Auto 6" returns other GTAs. When no result has the right number, found is false
// and the games are only similar ones.
async function searchGames(title, max) {
	const name = expandShortName(title);
	const wanted = toWords(name);
	const numbers = wanted.filter((word) => /^\d+$/.test(word) && word !== "1"); // first games rarely have the 1 in their title
	const score = (words) => (words.join(" ") === wanted.join(" ") ? 2 : numbers.every((n) => words.includes(n)) ? 1 : 0);
	const search = async (text) => {
		const results = await getJson(`${API}/games`, { title: text, limit: 30 });
		return results.map((game) => ({ id: game.gameID, title: game.external, score: score(toWords(game.external)) })).sort((a, b) => b.score - a.score);
	};

	let games = await search(name);
	const series = name.split(/\s+/).filter((word) => !numbers.includes(toWords(word)[0])).join(" ");
	if (!games[0]?.score && numbers.length && series) games = await search(series); // suggest the rest of the series
	return { name, found: games.length > 0 && games[0].score > 0, games: games.slice(0, max).map(({ id, title }) => ({ id, title })) };
}

// Returns a game's details and its current offers, cheapest first
async function getGame(id) {
	const [game, storeNames] = await Promise.all([getJson(`${API}/games`, { id }), getStoreNames()]);
	const offers = game.deals
		.map((d) => ({ store: storeNames[d.storeID] ?? "Unknown store", price: Number(d.price), retail: Number(d.retailPrice), savings: Math.round(Number(d.savings)), url: storeUrl(d.storeID, game.info), dealID: d.dealID }))
		.sort((a, b) => a.price - b.price);

	// Ratings and release date only come with a specific deal. The price is still useful without them.
	const details = offers.length ? await getJson(`${API}/deals`, { id: decodeURIComponent(offers[0].dealID) }).catch(() => null) : null;
	const info = details?.gameInfo ?? {};
	return {
		title: game.info.title,
		thumbnail: game.info.thumb,
		steamAppID: game.info.steamAppID,
		offers,
		lowest: game.cheapestPriceEver ? { price: Number(game.cheapestPriceEver.price), date: game.cheapestPriceEver.date } : null,
		steamRating: Number(info.steamRatingPercent) ? { text: info.steamRatingText, percent: info.steamRatingPercent, count: Number(info.steamRatingCount) } : null,
		metacritic: Number(info.metacriticScore) || null,
		releaseDate: info.releaseDate || null,
	};
}

module.exports = { searchGames, getGame, expandShortName, toWords };
