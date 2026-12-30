const { getJson } = require("./getJson");
const { expandShortName, toWords } = require("./deals");

// Discord's own list of about 26,000 games. The ids are the ones game mentions use: <@$id>
const LIST_URL = "https://discord.com/api/v10/applications/detectable";
const LIST_TTL_MS = 24 * 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;
const FEW_MATCHES = 5;

const toKey = (title) => toWords(title).join(" "); // so punctuation, case and "V" or "5" don't matter

// Suggested before anything is typed
const STARTERS = ["Minecraft", "Fortnite", "VALORANT", "League of Legends", "Counter-Strike 2", "Marvel Rivals", "Rocket League", "Apex Legends", "Overwatch", "Roblox", "HELLDIVERS 2", "Among Us"].map(toKey);

let games = [];
let refreshAt = 0;
let loading = null;

async function load() {
	const list = await getJson(LIST_URL);
	// The full list is large, so keep only what's needed
	games = list.map(({ id, name, aliases, icon_hash, cover_image_hash }) => ({
		id,
		name,
		image: icon_hash ?? cover_image_hash,
		key: toKey(name),
		aliasKeys: (aliases ?? []).map(toKey),
	}));
}

// Downloads the list if it's missing or a day old. If that fails, an older copy keeps being used.
async function loadGames() {
	if (Date.now() >= refreshAt) {
		loading ??= load()
			.then(() => (refreshAt = Date.now() + LIST_TTL_MS))
			.catch((error) => {
				refreshAt = Date.now() + RETRY_MS;
				console.error("Couldn't load Discord's game list:", error.message);
			})
			.finally(() => (loading = null));
		if (!games.length) await loading; // otherwise refresh in the background
	}
	return games;
}

const imageUrl = ({ id, image }) => (image ? `https://cdn.discordapp.com/app-icons/${id}/${image}.png?size=256` : null);

const withoutSpaces = (key) => key.replaceAll(" ", "");

// Lower is better, null means no match. Spaces don't matter for a full title: "war dogs" is WARDOGS.
function rank({ key, aliasKeys }, wanted) {
	if (key === wanted) return 0;
	if (withoutSpaces(key) === withoutSpaces(wanted) || aliasKeys.includes(wanted)) return 1;
	if (key.startsWith(wanted)) return 2;
	if (key.includes(` ${wanted}`)) return 3;
	return aliasKeys.some((alias) => alias.startsWith(wanted)) ? 4 : null;
}

// How many letters must be added, removed, changed or swapped to get from a to the start of b (or
// all of b, whichever is closer). Gives up and returns Infinity once it's more than max.
function typos(a, b, max) {
	let beforeLast = [];
	let last = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const row = [i];
		for (let j = 1; j <= b.length; j++) {
			row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], beforeLast[j - 2] + 1);
		}
		if (Math.min(...row) > max) return Infinity;
		[beforeLast, last] = [last, row];
	}
	const whole = last[b.length];
	const start = Math.min(...last) + 0.5; // prefer titles that match in full
	const best = Math.min(whole, start);
	return best > max + 0.5 ? Infinity : best;
}

function searchWithTypos(text) {
	const wanted = withoutSpaces(text);
	const max = wanted.length < 4 ? 0 : wanted.length < 8 ? 1 : 2;
	if (!max) return [];
	return games
		.map((game) => ({ game, rank: typos(wanted, withoutSpaces(game.key).slice(0, wanted.length + max), max) }))
		.filter((match) => match.rank !== Infinity);
}

const byRank = (a, b) => a.rank - b.rank || !a.game.image - !b.game.image || a.game.name.length - b.game.name.length;

// Games matching what's been typed so far, best first, each title once. Misspelled ones only
// come up when there are few real matches.
async function searchGames(text, max) {
	const wanted = toKey(expandShortName(text));
	const all = await loadGames();
	if (!wanted) return STARTERS.map((key) => all.find((game) => game.key === key)).filter(Boolean).slice(0, max);
	const matches = all.map((game) => ({ game, rank: rank(game, wanted) })).filter((match) => match.rank !== null).sort(byRank);
	if (matches.length < FEW_MATCHES) matches.push(...searchWithTypos(wanted).sort(byRank));
	const seen = new Set();
	return matches
		.map(({ game }) => game)
		.filter(({ key }) => !seen.has(key) && seen.add(key))
		.slice(0, max);
}

// Finds the game for a suggestion's id or a title typed in full.
// Returns { game, similar }: without an exact match, game is null and similar has the closest ones.
async function findGame(text, maxSimilar) {
	const all = await loadGames();
	if (!toKey(text)) return { game: null, similar: [] }; // only punctuation
	const byId = all.find(({ id }) => id === text);
	if (byId) return { game: byId, similar: [] };
	const similar = await searchGames(text, maxSimilar);
	const isExact = similar.length > 0 && [0, 1].includes(rank(similar[0], toKey(expandShortName(text))));
	return isExact ? { game: similar[0], similar: [] } : { game: null, similar };
}

module.exports = { loadGames, searchGames, findGame, imageUrl };
