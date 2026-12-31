const { createHash } = require("crypto");

const MAX_AVATARS = 500; // Discord allows a bot 2,000 emojis of its own
const NAME = /^p\d{17,20}_/; // the ones made here, so any others are left alone

const ANIMALS = ["🐶", "🐱", "🐭", "🐹", "🐰", "🦊", "🐻", "🐼", "🐨", "🐯", "🦁", "🐮", "🐷", "🐸", "🐵", "🐔", "🐧", "🐦", "🦆", "🦉", "🐺", "🐴", "🦄", "🐝", "🦋", "🐢", "🐙", "🦀", "🐬", "🐳", "🦈", "🦖"];

let emojis = null; // Collection of the bot's emojis, loaded on first use
const creating = new Map(); // name -> promise, so two clicks don't upload the same picture twice

// Embeds can't show a picture on every line, but they can show emojis. This turns someone's
// profile picture into an emoji that belongs to the bot, not the server, and returns it as text.
// Returns "" if that fails, so the caller can use nameEmoji instead.
async function avatarEmoji(client, member) {
	const hash = (member.avatar ?? member.user.avatar ?? "default").replace(/^a_/, "").slice(0, 8);
	const name = `p${member.id}_${hash}`;
	try {
		emojis ??= await client.application.emojis.fetch();
		const existing = emojis.find((emoji) => emoji.name === name);
		if (existing) return `${existing}`;
		if (!creating.has(name)) creating.set(name, create(client, member, name).finally(() => creating.delete(name)));
		return `${await creating.get(name)}`;
	} catch (error) {
		console.error("Avatar emoji error:", error.message);
		return "";
	}
}

async function create(client, member, name) {
	const ours = [...emojis.filter((emoji) => NAME.test(emoji.name)).values()].sort((a, b) => a.createdTimestamp - b.createdTimestamp);
	for (const old of ours.slice(0, Math.max(ours.length - MAX_AVATARS + 1, 0))) {
		await client.application.emojis.delete(old.id);
		emojis.delete(old.id);
	}
	const emoji = await client.application.emojis.create({ attachment: member.displayAvatarURL({ extension: "png", forceStatic: true, size: 128 }), name });
	emojis.set(emoji.id, emoji);
	return emoji;
}

// A standard emoji picked from someone's name, so the same name always gets the same one
const nameEmoji = (name) => ANIMALS[createHash("sha256").update(name).digest()[0] % ANIMALS.length];

module.exports = { avatarEmoji, nameEmoji };
