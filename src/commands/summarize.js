const Discord = require("discord.js");
const { SlashCommandBuilder } = require("@discordjs/builders");
const config = require("../config");
const { notConfigured } = require("../utils/featureGate");
const colors = require("../colors.json");
const { QuickDB } = require("quick.db");
const db = new QuickDB();
const ms = require("ms");
const { sanitizeReplyContent } = require("../utils/sanitizeReply");

function getImageAttachments(msg) {
	return msg.attachments.filter((a) => a.contentType && a.contentType.startsWith("image/"));
}

async function parseMessages(msgObj) {
	const res = [];

	msgObj
		.filter(
			(msg) =>
				msg.author &&
				!msg.author.bot &&
				(msg.content || getImageAttachments(msg).size > 0) &&
				Date.now() - msg.createdTimestamp <= 3 * 24 * 60 * 60 * 1000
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

module.exports = {
	parseMessages,
	data: new SlashCommandBuilder()
		.setName("summarize")
		.setDescription("Create a small summary based on the previous messages in the channel it was called in.")
		.addStringOption((option) => option.setName("question").setDescription("What would you like to ask in addition to the summary?").setRequired(false)),
	options: "(optional additional question)",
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
		await db.set(`${channel_id}.summarizeStarted`, Date.now());

		let responses = ["Checking the logs ...", "Pulling info from the NSA ...", "Reading the README.md ...", "Running logs through sanity checker ...", "Reading the terms of service ...", "Inspecting the fine print ..."];
		let choice = responses[Math.floor(Math.random() * responses.length)];
		let question = interaction.options.getString("question");
		await interaction.reply(`${choice} ${config.LOADING_EMOJI}`);

		await interaction.channel.messages
			.fetch({
				limit: 100,
			})
			.then(async (messages) => {
				let parsed = await parseMessages(messages);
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

				const response = await client.openai.chat.completions
					.create({
						model,
						messages: [
							{
								role: "system",
								content: prompt,
							},
							...parsed,
						],
					})
					.catch((err) => {
						console.log(err);
						return interaction.editReply("Something went wrong or was rate limited...");
					});

				if (!response || !response.choices) {
					return interaction.editReply("Something went wrong or was rate limited...");
				}
				const rawContent = response.choices[0].message.content.replaceAll("_", " ");
				const safeContent = sanitizeReplyContent(rawContent);
				let replyMessage = await interaction.editReply({ content: safeContent, fetchReply: true });

				await db.set(`${replyMessage.id}`, [
					{
						role: "system",
						content: `You summarized the conversation below. Assistant messages are follow-up questions; answer them in natural, concise language. Use participants' display names when giving context. Do not use emojis or em dashes. Keep responses under 2000 characters.`,
					},
					...parsed,
				]);

				return;
			})
			.catch((err) => {
				console.log(err);
				return interaction.editReply("Something went wrong or was rate limited...");
			});
	},
};
