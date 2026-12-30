const { SnowflakeUtil } = require("discord.js");
const { QuickDB } = require("quick.db");

const db = new QuickDB().table("lobbies"); // saved to disk, so the buttons still work after a restart
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

const queues = new Map(); // message id -> the change being saved

const saveLobby = (messageId, lobby) => db.set(messageId, lobby);

// Runs change(lobby) and saves the lobby it returns, or deletes it if that's null. Changes to the same
// lobby wait for each other, so people joining at the same moment don't overwrite one another.
function updateLobby(messageId, change) {
	const run = async () => {
		const lobby = await db.get(messageId);
		const updated = await change(lobby);
		if (updated) await db.set(messageId, updated);
		else if (lobby) await db.delete(messageId);
	};
	const result = (queues.get(messageId) ?? Promise.resolve()).then(run);
	const settled = result.catch(() => {}).then(() => queues.get(messageId) === settled && queues.delete(messageId));
	queues.set(messageId, settled);
	return result;
}

// Deletes lobbies older than a week. They're keyed by message id, which contains its date.
async function pruneLobbies() {
	for (const { id } of await db.all()) {
		if (SnowflakeUtil.timestampFrom(id) < Date.now() - KEEP_MS) await db.delete(id);
	}
}

module.exports = { saveLobby, updateLobby, pruneLobbies };
