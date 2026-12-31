const Discord = require("discord.js");
const { SlashCommandBuilder } = require("@discordjs/builders");
const config = require("../config");
const { notConfigured } = require("../utils/featureGate");
const { emoji } = require("../utils/emojis");
const colors = require("../colors.json");
const { QuickDB } = require("quick.db");
const db = new QuickDB();
const ms = require("ms");
const { sanitizeReplyContent } = require("../utils/sanitizeReply");
const { LIMITS, checkDailyLimit, createCompletion, trimConversation } = require("../utils/ai");

const HOUR_MS = 60 * 60 * 1000;
const DEFAULT_MESSAGES = 100;
const DEFAULT_AGE_MS = 3 * 24 * HOUR_MS;
const MAX_HOURS = 168;
const MAX_FETCHES = 10; // of 100 messages each, bot messages included

function getImageAttachments(msg) {
	return msg.attachments.filter((a) => a.contentType && a.contentType.startsWith("image/"));
}

async function parseMessages(msgObj, maxAgeMs = DEFAULT_AGE_MS) {
	const res = [];

	msgObj
		.filter(
			(msg) =>
				msg.author &&
				!msg.author.bot &&
				(msg.content || getImageAttachments(msg).size > 0) &&
				Date.now() - msg.createdTimestamp <= maxAgeMs
		)
		.map((msg) => {
			const author = msg.author;
			const content = msg.content || "";
			const user = msg.member?.displayName || author.globalName || author.username;
			const imageAttachments = getImageAttachments(msg);
			const textPart = `${user}: ${content.trim() || "[attached image(s)]"}`.trim();

			let messageContent;
			if (imageAttachments.size > 0) {
				messageContent = [{ type: "text", text: textPart }];
				for (const attachment of imageAttachments.values()) {
					messageContent.push({ type: "image_url", image_url: { url: attachment.url } });
				}
			} else {
				messageContent = textPart;
			}

			res.push({
				role: "user",
				name: user.replaceAll(" ", "_"),
				content: messageContent,
			});
		});

	return res.reverse();
}

// The channel's newest messages from people, oldest first, going back as far as needed
async function fetchRecent(channel, max, maxAgeMs) {
	let recent = [];
	let before;
	for (let i = 0; i < MAX_FETCHES && recent.length < max; i++) {
		const page = await channel.messages.fetch({ limit: 100, before });
		recent = [...(await parseMessages(page, maxAgeMs)), ...recent];
		const oldest = page.last();
		if (page.size < 100 || Date.now() - oldest.createdTimestamp > maxAgeMs) break;
		before = oldest.id;
	}
	return recent.slice(-max);
}

// Names are sent to the AI with underscores for spaces, so put the spaces back when it repeats
// them. Other underscores, like the ones in links, stay as they are.
function restoreNames(text, messages) {
	for (const { name, content } of messages) {
		if (!name?.includes("_")) continue;
		const line = Array.isArray(content) ? content[0]?.text : content; // starts with the real name
		const realName = line?.slice(0, name.length);
		if (realName?.replaceAll(" ", "_") === name) text = text.replaceAll(name, realName);
	}
	return text;
}

module.exports = {
	createdAt: "2024-02-09",
	updatedAt: "2026-12-30",
	parseMessages,
	restoreNames,
	data: new SlashCommandBuilder()
		.setName("summarize")
		.setDescription("Create a small summary based on the previous messages in the channel it was called in.")
		.addStringOption((option) => option.setName("question").setDescription("What would you like to ask in addition to the summary?").setRequired(false).setMaxLength(1000))
		.addIntegerOption((option) => option.setName("messages").setDescription(`How many recent messages to read (up to ${LIMITS.summaryMessages})`).setRequired(false).setMinValue(1).setMaxValue(LIMITS.summaryMessages))
		.addIntegerOption((option) => option.setName("hours").setDescription(`Only read messages from the last X hours (up to ${MAX_HOURS})`).setRequired(false).setMinValue(1).setMaxValue(MAX_HOURS)),
	options: "(question) (messages) (hours)",
	async execute(interaction, args, client) {
		if (!config.OPENROUTER_KEY) {
			return notConfigured(interaction, {
				command: "summarize",
				description: "Summarize recent messages in this channel using AI.",
				envVar: "OPENROUTER_KEY",
			});
		}
		const channel_id = interaction.channel.id;
		const summarizeStarted = await db.get(`${channel_id}.summarizeStarted`);
		if (summarizeStarted && Date.now() - summarizeStarted <= 30000) {
			return interaction.reply({
				content: `Please wait ${ms(30000 - (Date.now() - summarizeStarted))} before starting another query!`,
				flags: Discord.MessageFlags.Ephemeral,
			});
		}
		const limitMessage = checkDailyLimit(interaction.user.id);
		if (limitMessage) return interaction.reply({ content: limitMessage, flags: Discord.MessageFlags.Ephemeral });
		await db.set(`${channel_id}.summarizeStarted`, Date.now());

		let responses = ["Checking the logs ...", "Pulling info from the NSA ...", "Reading the README.md ...", "Running logs through sanity checker ...", "Reading the terms of service ...", "Inspecting the fine print ..."];
		let choice = responses[Math.floor(Math.random() * responses.length)];
		let question = interaction.options.getString("question");
		await interaction.reply(`${choice} ${emoji("loading")}`);

		// With only one of the two given, the other doesn't hold it back
		const count = interaction.options.getInteger("messages");
		const hours = interaction.options.getInteger("hours");
		const max = count ?? (hours ? LIMITS.summaryMessages : DEFAULT_MESSAGES);
		const maxAgeMs = hours ? hours * HOUR_MS : count ? Infinity : DEFAULT_AGE_MS;

		await fetchRecent(interaction.channel, max, maxAgeMs)
			.then(async (parsed) => {
				if (!parsed || parsed.length == 0) {
					return interaction.editReply("Could not find any messages to summarize...");
				}
				let prompt = `Summarize the following messages in plain, natural language. 
                     Use topic headers and brief bullet points. Say what was discussed or decided; do not rephrase at length or restate the same point. 
                     One short phrase or sentence per bullet; no filler (e.g. avoid "The conversation touched on...", "It was noted that..."). 
                     When attributing, use the participants' display names naturally (e.g. **Ben** suggested...), not "Name: message" style. Always bold every display name with **name**. Never use "User" or "A user". 
                     Do not use emojis or em dashes in your response; use commas or periods instead. 
                     When a message includes an image and there is text about it or replies to it, analyze the image for its subject and add those details to the summary so the discussion around the image is clear. 
                     Keep the summary under 2000 characters. `;
				if (question) {
					prompt += " With an answer to the following question within the scope of the messages: " + question;
				}

				const hasImages = parsed.some((m) => Array.isArray(m.content));
				const model = hasImages && client.visionModelName ? client.visionModelName : client.modelName;

				const response = await createCompletion(client, { model, messages: [{ role: "system", content: prompt }, ...parsed], maxMessages: LIMITS.summaryMessages })
					.catch((err) => {
						console.log(err);
						return interaction.editReply("Something went wrong or was rate limited...");
					});

				if (!response || !response.choices) {
					return interaction.editReply("Something went wrong or was rate limited...");
				}
				const rawContent = restoreNames(response.choices[0].message.content, parsed);
				const safeContent = sanitizeReplyContent(rawContent).slice(0, 2000);
				let replyMessage = await interaction.editReply({ content: safeContent, fetchReply: true });

				await db.set(`${replyMessage.id}`, trimConversation([
					{
						role: "system",
						content: `You summarized the conversation below. Your first message is that summary, and what comes after it is follow-up questions; answer them in natural, concise language. Use participants' display names when giving context. Do not use emojis or em dashes. Keep responses under 2000 characters.`,
					},
					...parsed,
					{ role: "assistant", content: rawContent },
				]));

				return;
			})
			.catch((err) => {
				console.log(err);
				return interaction.editReply("Something went wrong or was rate limited...");
			});
	},
};
