// The emojis the bot uses, by name. To use your own (animated or not), upload it to the bot in the
// Developer Portal under Emojis, with the same name as one here, then restart the bot. Emojis the
// bot owns work in every server, unlike a server's custom ones.
const DEFAULTS = {
	loading: "⏳",
	dice: "🎲",
	coin: "🪙",
	reminder: "⏰",
	delete: "🗑️",
};

const custom = new Map(); // name -> the bot's own emoji, as text

// Call once the bot is online. The defaults are used until this finishes, or if it fails.
async function loadEmojis(client) {
	try {
		for (const uploaded of (await client.application.emojis.fetch()).values()) {
			if (Object.hasOwn(DEFAULTS, uploaded.name)) custom.set(uploaded.name, `${uploaded}`);
		}
		if (custom.size) console.log(`Using custom emojis: ${[...custom.keys()].join(", ")}`);
	} catch (error) {
		console.error("Couldn't load the bot's emojis:", error.message);
	}
}

const emoji = (name) => custom.get(name) ?? DEFAULTS[name];

module.exports = { loadEmojis, emoji };
