const { randomUUID } = require("crypto");
const { DiscordAPIError } = require("discord.js");
const { QuickDB } = require("quick.db");
const { emoji } = require("./emojis");

const db = new QuickDB().table("reminders"); // saved to disk, so reminders survive restarts
const MAX_TIMER_MS = 60 * 60 * 1000; // re-check at least hourly; setTimeout also can't exceed ~24 days
const RETRY_MS = 60 * 1000;
const LATE_MS = 2 * 60 * 1000;

let client = null;
let timer = null;
let delivering = false;

// Every pending reminder (or one user's), soonest first
async function listReminders(userId) {
	const rows = await db.all();
	return rows
		.map(({ id, value }) => ({ id, ...value }))
		.filter((r) => !userId || r.userId === userId)
		.sort((a, b) => a.dueAt - b.dueAt);
}

async function addReminder({ userId, channelId, text, dueAt }) {
	await db.set(randomUUID(), { userId, channelId, text, dueAt, createdAt: Date.now() });
	await schedule();
}

async function removeReminder(id) {
	await db.delete(id);
}

function buildMessage({ userId, text, dueAt }) {
	const late = Date.now() - dueAt > LATE_MS ? `\n-# This was due <t:${Math.floor(dueAt / 1000)}:R>, but I was offline.` : "";
	// Only ping the person who set it, whatever their text contains
	return { content: `${emoji("reminder")} <@${userId}> Reminder: ${text}${late}`, allowedMentions: { users: [userId] } };
}

// Resolves once the reminder is dealt with. Throws if it's worth trying again later.
async function deliver(reminder) {
	const message = buildMessage(reminder);
	try {
		const channel = await client.channels.fetch(reminder.channelId);
		await channel.send(message);
	} catch (error) {
		const permanent = error instanceof DiscordAPIError && error.status >= 400 && error.status < 500 && error.status !== 429;
		if (!permanent) throw error;
		// The channel is gone or the bot lost access to it, so fall back to a DM
		console.error(`Reminder channel unavailable (${error.message}), sending a DM instead`);
		await client.users.send(reminder.userId, message).catch((dmError) => {
			console.error("Reminder dropped, DM failed too:", dmError.message);
		});
	}
}

async function deliverDue() {
	if (delivering) return;
	delivering = true;
	let failed = false;
	try {
		for (const reminder of await listReminders()) {
			if (reminder.dueAt > Date.now()) break;
			try {
				await deliver(reminder);
				await removeReminder(reminder.id);
			} catch (error) {
				failed = true;
				console.error("Reminder failed, will retry:", error.message);
			}
		}
	} finally {
		delivering = false;
	}
	await schedule(failed ? RETRY_MS : 0);
}

// Sets one timer for whichever reminder is due next
async function schedule(minDelay = 0) {
	if (!client) return;
	const [next] = await listReminders();
	clearTimeout(timer);
	if (!next) return;
	const delay = Math.min(Math.max(next.dueAt - Date.now(), minDelay), MAX_TIMER_MS);
	timer = setTimeout(() => deliverDue().catch((error) => console.error("Reminder error:", error)), delay);
}

// Call once the bot is online. Anything that came due while it was offline is sent right away.
async function startReminders(readyClient) {
	client = readyClient;
	await deliverDue();
}

module.exports = { startReminders, addReminder, removeReminder, listReminders };
