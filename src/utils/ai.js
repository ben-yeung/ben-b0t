const { SnowflakeUtil } = require("discord.js");
const { QuickDB } = require("quick.db");
const db = new QuickDB();
const { anonymizeMessages } = require("./aiPrivacy");

// Generous on purpose: normal use never gets near these, they only stop extremes.
const LIMITS = {
	userPerDay: 100, // AI requests per person
	totalPerDay: 500, // AI requests across every server
	followUpCooldownMs: 3000, // between one person's replies to the bot
	historyMessages: 120, // sent per request, enough for /ask with the maximum 100 context messages
	summaryMessages: 300, // most /summarize can be asked to read
	historyChars: 60000,
	historyImages: 10,
	responseTokens: 2000, // Discord messages cap at 2000 characters anyway
	keepDays: 30, // how long conversations can still be replied to
};

let usage = { day: "", total: 0, users: new Map() };
const lastFollowUp = new Map(); // user id -> time

// Counts one AI request. Returns null if it's allowed, or a message explaining why it isn't.
function checkDailyLimit(userId) {
	const day = new Date().toDateString();
	if (usage.day !== day) usage = { day, total: 0, users: new Map() };

	const used = usage.users.get(userId) ?? 0;
	if (used >= LIMITS.userPerDay) return `You've hit today's limit of ${LIMITS.userPerDay} AI requests. It resets at midnight!`;
	if (usage.total >= LIMITS.totalPerDay) {
		console.error(`Daily AI limit of ${LIMITS.totalPerDay} requests reached`);
		return "I've hit my AI limit for today. It resets at midnight!";
	}
	usage.users.set(userId, used + 1);
	usage.total++;
	return null;
}

// True if this person replied to the bot too recently. Otherwise starts their cooldown.
function followUpTooSoon(userId) {
	const now = Date.now();
	if (now - (lastFollowUp.get(userId) ?? 0) < LIMITS.followUpCooldownMs) return true;
	lastFollowUp.set(userId, now);
	return false;
}

// Keeps the system prompt and the newest messages that fit, and swaps older images for a note
function trimConversation(messages, maxMessages = LIMITS.historyMessages) {
	const [system, ...rest] = messages;
	const kept = [];
	let chars = 0;
	let images = 0;
	for (const message of rest.slice(-maxMessages).reverse()) {
		let { content } = message;
		if (Array.isArray(content)) {
			content = content.map((part) => (part.type === "image_url" && ++images > LIMITS.historyImages ? { type: "text", text: "[image no longer shown]" } : part));
		}
		chars += Array.isArray(content) ? content.reduce((sum, part) => sum + (part.text?.length ?? 0), 0) : (content?.length ?? 0);
		if (kept.length && chars > LIMITS.historyChars) break;
		kept.push({ ...message, content });
	}
	return [system, ...kept.reverse()];
}

// Every AI request goes through here so the size limits and privacy cleanup always apply.
// People in the answer are written as <@id>: save it like that, and use showNames before posting it.
async function createCompletion(client, { model, messages, maxMessages, guild }) {
	const { safeMessages, restoreIds } = await anonymizeMessages(trimConversation(messages, maxMessages), client, guild);
	const response = await client.openai.chat.completions.create({ model, messages: safeMessages, max_tokens: LIMITS.responseTokens });
	const answer = response?.choices?.[0]?.message;
	if (answer?.content) answer.content = restoreIds(answer.content);
	return response;
}

// Deletes saved conversations older than keepDays. They're keyed by the bot's message id, which contains its date.
async function pruneConversations() {
	const cutoff = Date.now() - LIMITS.keepDays * 24 * 60 * 60 * 1000;
	const isOld = (id) => /^\d{17,20}$/.test(id) && SnowflakeUtil.timestampFrom(id) < cutoff;

	const asks = await db.get("ask"); // /ask conversations: { [messageId]: messages }
	if (asks) {
		const current = Object.fromEntries(Object.entries(asks).filter(([id]) => !isOld(id)));
		if (Object.keys(current).length < Object.keys(asks).length) await db.set("ask", current);
	}
	// /summarize conversations are rows of their own. Only arrays are conversations, other ids hold cooldowns.
	for (const { id, value } of await db.all()) {
		if (Array.isArray(value) && isOld(id)) await db.delete(id);
	}
}

module.exports = { LIMITS, checkDailyLimit, followUpTooSoon, trimConversation, createCompletion, pruneConversations };
