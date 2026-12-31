/**
 * Keeps names, usernames and Discord ids out of what's sent to the AI.
 *
 * The bot writes people as <@id> in conversations, which stay on this machine. Each request
 * swaps those for labels like Member_1, and the answer's labels are swapped back to <@id>.
 * showNames then turns them into real names for Discord. Labels are numbered from 1 in every
 * request, so they mean nothing outside it.
 */

const { escapeMarkdown } = require("discord.js");
const config = require("../config");

const USER_MENTION = /<@!?(\d+)>/g;
const ROLE_MENTION = /<@&(\d+)>/g;
const CHANNEL_MENTION = /<#(\d+)>/g;
const CUSTOM_EMOJI = /<a?:(\w+):\d+>/g;
const COMMAND_MENTION = /<\/([^:>]+):\d+>/g;
// Message, attachment and avatar links all contain ids
const DISCORD_LINK_WITH_ID = /https?:\/\/(?:[\w-]+\.)*discord(?:app)?\.(?:com|net)\/[^\s<>)\]]*\d{17,20}[^\s<>)\]]*/gi;
const DISCORD_HOST = /(?:^|\.)discord(?:app)?\.(?:com|net)$/i;

const LABEL = /(?<![\p{L}\p{N}])Member(?:\\?_| )(\d+)(?!\d)/giu; // forgiving, as models don't always copy it exactly
const LABEL_NOTE = " People are written as labels like Member_1. When you mention someone, copy their label exactly, one label per person. Never explain or comment on the labels.";
const MIN_TYPED_NAME_LENGTH = 3; // shorter names match too many ordinary words

const MEMBER_FETCH_TIMEOUT_MS = 5000;
const MAX_MEMBERS_PER_FETCH = 100; // Discord's limit
const MAX_USER_FETCHES = 10; // people who left the server, one request each
const IMAGE_TIMEOUT_MS = 10000;
const MAX_IMAGE_BYTES = 14 * 1024 * 1024; // for all images in a request together

const textOf = ({ content }) => (Array.isArray(content) ? content.map((part) => part.text ?? "").join("\n") : (content ?? ""));

function findUserIds(messages) {
	return [...new Set(messages.flatMap((message) => [...textOf(message).matchAll(USER_MENTION)].map((match) => match[1])))];
}

// Makes sure these people's names are known, which they may not be after a restart
async function loadPeople(client, guild, userIds) {
	const missing = guild ? userIds.filter((id) => !guild.members.cache.has(id)) : [];
	if (missing.length) {
		await guild.members
			.fetch({ user: missing.slice(0, MAX_MEMBERS_PER_FETCH), time: MEMBER_FETCH_TIMEOUT_MS })
			.catch((error) => console.error("Error loading members:", error.message));
	}
	const unknown = userIds.filter((id) => !client.users.cache.has(id));
	await Promise.allSettled(unknown.slice(0, MAX_USER_FETCHES).map((id) => client.users.fetch(id)));
}

// Swaps names people typed out, like "ben said", for <@id>. Links are left alone so they still work.
function tagTypedNames(text, userIds, client, guild) {
	const idByName = new Map();
	for (const id of userIds) {
		const user = client.users.cache.get(id);
		for (const name of [guild?.members.cache.get(id)?.nickname, user?.globalName, user?.username]) {
			const key = name?.toLowerCase();
			if (key?.length >= MIN_TYPED_NAME_LENGTH && !idByName.has(key)) idByName.set(key, id);
		}
	}
	if (!idByName.size) return text;
	const names = [...idByName.keys()].sort((a, b) => b.length - a.length).map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
	const pattern = new RegExp(`https?://\\S+|<[^<>\\s]+>|(?<![\\p{L}\\p{N}_])(?:${names.join("|")})(?![\\p{L}\\p{N}_])`, "giu");
	return text.replace(pattern, (match) => {
		const id = idByName.get(match.toLowerCase());
		return id ? `<@${id}>` : match;
	});
}

// For text that goes in a system prompt, where typed names aren't swapped automatically
async function tagNames(text, messages, client, guild) {
	const userIds = findUserIds([...messages, { content: text }]);
	await loadPeople(client, guild, userIds);
	return tagTypedNames(text, userIds, client, guild);
}

// Turns <@id> into the name people see in Discord. Only for text the bot posts, never for the AI.
function showNames(text, client, guild) {
	return text.replace(USER_MENTION, (_, id) => {
		const name = guild?.members.cache.get(id)?.displayName ?? client.users.cache.get(id)?.displayName;
		return name ? escapeMarkdown(name) : "someone";
	});
}

// Replaces everything else that contains an id
function stripIds(text, guild) {
	return text
		.replace(ROLE_MENTION, (_, id) => `@${guild?.roles.cache.get(id)?.name ?? "role"}`)
		.replace(CHANNEL_MENTION, (_, id) => `#${guild?.channels.cache.get(id)?.name ?? "channel"}`)
		.replace(CUSTOM_EMOJI, ":$1:")
		.replace(COMMAND_MENTION, "/$1")
		.replace(DISCORD_LINK_WITH_ID, "[Discord link]");
}

function isDiscordUrl(url) {
	return URL.canParse(url) && DISCORD_HOST.test(new URL(url).hostname);
}

// Returns null if the image is gone, too big or not an image
async function downloadImage(url) {
	try {
		const response = await fetch(url, { signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS) });
		const type = response.headers.get("content-type")?.split(";")[0] ?? "";
		const tooBig = Number(response.headers.get("content-length")) > MAX_IMAGE_BYTES;
		if (!response.ok || !type.startsWith("image/") || tooBig) {
			await response.body?.cancel();
			return null;
		}
		return { type, data: Buffer.from(await response.arrayBuffer()) };
	} catch (error) {
		console.error("Error downloading image for AI:", error.message);
		return null;
	}
}

// Discord's image links contain ids, so those images are sent as data instead
async function downloadDiscordImages(messages) {
	const parts = messages.flatMap(({ content }) => (Array.isArray(content) ? content : []));
	const urls = new Set(parts.filter((part) => part.type === "image_url" && isDiscordUrl(part.image_url.url)).map((part) => part.image_url.url));
	return new Map(await Promise.all([...urls].map(async (url) => [url, await downloadImage(url)])));
}

// The last step before sending. Returns the messages to send, and a function that puts <@id>
// back in place of the labels in the answer.
async function anonymizeMessages(messages, client, guild) {
	const botId = client.user?.id;
	const userIds = findUserIds(messages).filter((id) => id !== botId);
	const [images] = await Promise.all([downloadDiscordImages(messages), loadPeople(client, guild, userIds)]);

	const cleanText = (text, role) => {
		const tagged = role === "system" ? text : tagTypedNames(text, userIds, client, guild);
		return stripIds(tagged.replace(USER_MENTION, (_, id) => (id === botId ? config.BOT_NAME : `Member_${userIds.indexOf(id) + 1}`)), guild);
	};

	let bytesLeft = MAX_IMAGE_BYTES;
	const cleanPart = (part) => {
		if (part.type === "text") return { ...part, text: cleanText(part.text) };
		if (part.type !== "image_url" || !images.has(part.image_url.url)) return part;
		const image = images.get(part.image_url.url);
		if (!image || image.data.length > bytesLeft) return { type: "text", text: "[image unavailable]" };
		bytesLeft -= image.data.length;
		return { type: "image_url", image_url: { url: `data:${image.type};base64,${image.data.toString("base64")}` } };
	};

	// Newest first, so those images get the space. Only role and content are sent: conversations
	// saved by older versions also have a name.
	const safeMessages = messages
		.toReversed()
		.map(({ role, content }) => ({ role, content: Array.isArray(content) ? content.map(cleanPart) : cleanText(content ?? "", role) }))
		.reverse();
	if (userIds.length && safeMessages[0].role === "system") safeMessages[0].content += LABEL_NOTE;

	const restoreIds = (text) => text.replace(LABEL, (label, number) => (userIds[number - 1] ? `<@${userIds[number - 1]}>` : label));
	return { safeMessages, restoreIds };
}

module.exports = { anonymizeMessages, tagNames, showNames };
