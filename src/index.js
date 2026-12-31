const { Client, GatewayIntentBits, Collection, ChannelType } = require("discord.js");
const Discord = require("discord.js");
const config = require("./config");
const token = config.TOKEN; // Discord Bot Token

if (config.missingRequired.length) {
	console.error(`Can't start: add ${config.missingRequired.join(" and ")} to your .env (see .env.example).`);
	process.exit(1);
}

const { initializeCommands } = require("./deploy");
const { OpenAI } = require("openai");

const client = new Discord.Client({
	intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
	// Never ping anyone because of text the bot repeats. Messages that should ping set their own allowedMentions.
	allowedMentions: { parse: [], repliedUser: true },
});

const cron = require("cron");
const { QuickDB } = require("quick.db");
const db = new QuickDB();
const { sanitizeReplyContent } = require("./utils/sanitizeReply");
const { fetchTodaysEvents, buildEventEmbeds } = require("./utils/calendar");
const { TIME_ZONE } = require("./utils/timeZone");
const { loadGames } = require("./utils/games");
const { loadEmojis } = require("./utils/emojis");
const { pruneLobbies } = require("./utils/lobbies");
const { startReminders } = require("./utils/reminders");
const { checkDailyLimit, followUpTooSoon, createCompletion, trimConversation, pruneConversations } = require("./utils/ai");
const { showNames } = require("./utils/aiPrivacy");
const { google } = require("googleapis");
const { OAuth2 } = google.auth;

const openai = new OpenAI({
	apiKey: config.OPENROUTER_KEY,
	baseURL: "https://openrouter.ai/api/v1",
	defaultHeaders: {
		"HTTP-Referer": "https://github.com/ben-b0t-v3",
		"X-Title": "Discord Bot",
	},
});
client.openai = openai;
client.modelName = "google/gemini-3.1-flash-lite";
client.visionModelName = "google/gemini-3-flash-preview";

let calendar;
let checkCalendar = async () => {
	console.log("Calendar disabled (missing config)");
	return { status: "disabled" };
};

if (config.calendarEnabled) {
	const oAuth2Client = new OAuth2(config.G_CALENDAR_CLIENT_ID, config.G_CALENDAR_CLIENT_SECRET);
	oAuth2Client.setCredentials({
		refresh_token: config.G_REFRESH_TOKEN,
	});

	calendar = google.calendar({
		version: "v3",
		auth: oAuth2Client,
	});

	checkCalendar = async () => {
		let events = await fetchTodaysEvents(calendar);

		if (!events || !events.length) {
			console.log("No events found :(");
			return { status: "no-events" };
		}

		const targetChannel = client.channels.cache.get(config.ANNOUNCEMENT_CHANNEL_ID);
		if (targetChannel == undefined) {
			console.log("Channel for announcements not found");
			return { status: "no-channel" };
		}

		const embeds = buildEventEmbeds(events);
		for (const embed of embeds) {
			await targetChannel.send({ embeds: [embed] });
		}
		return { status: "sent", count: embeds.length };
	};

	const eventCheck = new cron.CronJob(
		"00 00 00 * * *",
		async () => {
			console.log("Checking for events to announce today");
			try {
				await checkCalendar();
			} catch (error) {
				console.error("Error in checkCalendar cron job:", error);
			}
		},
		undefined,
		true,
		TIME_ZONE,
	);
	eventCheck.start();
} else {
	console.log(config.calendarPartlySet ? `Calendar disabled: only partly set up, still missing ${config.missingCalendar.join(", ")}` : "Calendar disabled (not set up)");
}

// Clear out old AI conversations and /lfg lobbies at startup and once a day
const pruneOldData = () => {
	pruneConversations().catch((error) => console.error("Error pruning conversations:", error));
	pruneLobbies().catch((error) => console.error("Error pruning lobbies:", error));
};
pruneOldData();
setInterval(pruneOldData, 24 * 60 * 60 * 1000);

client.on("threadCreate", async (thread) => {
	console.log("Thread created:", thread.name);
	thread.join().catch((error) => {
		console.error("Error joining thread:", error);
	});
});

client.mute = new Map(); // commands/mute.js and commands/unmute.js commands
client.logs = new Map(); // commands/log.js command
client.counter = new Map(); // Keeping track of message streaks in client.on('message'...)
client.help = new Map(); // commands/help.js command
client.responses = new Map(); // commands/menu.js command
client.summaries = new Map(); // Tracks /summarize command interactions to listen for replies with followups
client.askCooldowns = new Map();
client.askFollowUpInProgress = new Set();
client.summarizeFollowUpInProgress = new Set();

client.commands = new Collection();
client.pendingAskMessage = new Map();

client.on("interactionCreate", async (interaction) => {
	// Handle the /checkevents "Send to #announcements" button
	if (interaction.isButton() && interaction.customId === "calendar_send_announcements") {
		if (!interaction.channel.permissionsFor(interaction.member).has(Discord.PermissionFlagsBits.Administrator)) {
			return interaction.reply({ content: "You do not have permission to do this.", flags: Discord.MessageFlags.Ephemeral });
		}
		await interaction.deferUpdate();
		try {
			const result = await checkCalendar();
			const messages = {
				sent: `Sent ${result.count} event${result.count === 1 ? "" : "s"} to #announcements!`,
				"no-events": "No events found for today — nothing was sent.",
				"no-channel": "Couldn't find the #announcements channel — nothing was sent.",
				disabled: "Calendar integration is disabled — nothing was sent.",
			};
			const content = messages[result?.status] ?? "Done, but the result was unclear. Check the console.";
			await interaction.editReply({ content, embeds: [], components: [] });
		} catch (err) {
			console.error("Error sending calendar events via button:", err);
			await interaction.editReply({ content: "Failed to send events. Check the console.", embeds: [], components: [] });
		}
		return;
	}
	// Join and Leave on /lfg lobbies. Handled here so they keep working after a restart.
	const { BUTTON_PREFIX, handleLobbyButton } = require("./commands/lfg.js");
	if (interaction.isButton() && interaction.customId.startsWith(BUTTON_PREFIX)) {
		return handleLobbyButton(interaction, client).catch((error) => console.error("Error in lobby button:", error));
	}
	if (interaction.isAutocomplete()) {
		return client.commands.get(interaction.commandName)?.autocomplete?.(interaction).catch((error) => console.error("Autocomplete error:", error.message));
	}
	if (interaction.isModalSubmit()) {
		const { REMIND_MODAL_PREFIX, handleRemindModal } = require("./commands/remindMessage.js");
		if (interaction.customId.startsWith(REMIND_MODAL_PREFIX)) {
			return handleRemindModal(interaction).catch((error) => {
				console.error("Error in remind-about-message modal:", error);
				const reply = { content: "Something went wrong while setting that reminder.", flags: Discord.MessageFlags.Ephemeral };
				return (interaction.deferred ? interaction.editReply(reply.content) : interaction.reply(reply)).catch(console.error);
			});
		}

		const { ASK_ABOUT_MESSAGE_MODAL_ID, getPendingAndClean } = require("./commands/askMessage.js");
		const { askWithMessageContext, SYSTEM_PROMPT } = require("./commands/ask.js");
		if (interaction.customId === ASK_ABOUT_MESSAGE_MODAL_ID) {
			const question = interaction.fields.getTextInputValue("question");
			const ASK_COOLDOWN_MS = 10000;
			const lastAsk = client.askCooldowns?.get(interaction.user.id);
			if (lastAsk && Date.now() - lastAsk < ASK_COOLDOWN_MS) {
				return interaction.reply({
					content: `Please wait ${Math.ceil((ASK_COOLDOWN_MS - (Date.now() - lastAsk)) / 1000)}s before asking again.`,
					flags: Discord.MessageFlags.Ephemeral,
				});
			}
			const pending = getPendingAndClean(client, interaction.user.id);
			if (!pending) {
				return interaction.reply({
					content: "This request expired. Right-click the message and use **Ask about this message** again.",
					flags: Discord.MessageFlags.Ephemeral,
				});
			}
			const limitMessage = checkDailyLimit(interaction.user.id);
			if (limitMessage) return interaction.reply({ content: limitMessage, flags: Discord.MessageFlags.Ephemeral });
			client.askCooldowns.set(interaction.user.id, Date.now());
			await interaction.deferReply();
			try {
				const result = await askWithMessageContext(client, question, {
					imageUrl: pending.imageUrl,
					messageText: pending.messageText,
					guild: interaction.guild,
				});
				if (!result) return interaction.editReply("Something went wrong or was rate limited...");
				const { answer, userContent } = result;
				// Together they must fit in one Discord message, so shorten a long question before the answer
				const shownQuestion = question.length > 300 ? `${question.slice(0, 299)}…` : question;
				let replyWithQuestion = `**Question:** ${shownQuestion}\n\n${sanitizeReplyContent(showNames(answer ?? "", client, interaction.guild))}`;
				if (replyWithQuestion.length > 2000) replyWithQuestion = `${replyWithQuestion.slice(0, 1997)}...`;
				const replyMessage = await interaction.editReply({ content: replyWithQuestion, fetchReply: true });
				const conversation = [
					{ role: "system", content: SYSTEM_PROMPT },
					{ role: "user", content: userContent },
					{ role: "assistant", content: answer },
				];
				await db.set(`ask.${replyMessage.id}`, conversation);
			} catch (err) {
				console.error("Error in ask-about-message modal:", err);
				return interaction.editReply("An error occurred while processing your request.");
			}
		}
		return;
	}

	if (!interaction.isCommand()) return;
	const command = client.commands.get(interaction.commandName);
	if (!command) return;

	if (command.permission) {
		const user = interaction.member;
		const userPerms = interaction.channel.permissionsFor(user);
		if (!userPerms || !userPerms.has(command.permission)) return interaction.reply("You do not have the permissions to use this command :(");
	}

	try {
		await command.execute(interaction, [], client);
	} catch (error) {
		console.error("Command execution error:", error);
		const errorMessage = "There was an error executing this command!";
		if (interaction.replied || interaction.deferred) {
			await interaction.followUp({ content: errorMessage, flags: Discord.MessageFlags.Ephemeral }).catch(console.error);
		} else {
			await interaction.reply({ content: errorMessage, flags: Discord.MessageFlags.Ephemeral }).catch(console.error);
		}
	}
});

client.on("clientReady", async () => {
	loadEmojis(client);
	startReminders(client).catch((error) => console.error("Error starting reminders:", error));
	await initializeCommands(client);
	loadGames(); // in the background, so the first /lfg suggestions are quick
	client.LOOP = false;
	client.calendar = calendar;
	// checkCalendar();

	client.user.setActivity(config.BOT_ACTIVITY, {
		type: "WATCHING",
	});

	console.log(`${client.user.username} is online!`);
});

const AI_NOT_SET_UP = "I can't reply to this because AI isn't set up right now. Ask a server admin to enable it.";

client.on("messageCreate", async (message) => {
	if (message.author.bot) return;
	if (!message.guild) return message.reply("Sorry I don't do direct messages.").catch(() => {});

	// Logic for handling follow-up replies: /ask and /summarize
	if (message.type == 19) {
		const refId = message.reference.messageId;
		if (!refId) return;

		const askData = await db.get(`ask.${refId}`);
		if (askData) {
			if (client.askFollowUpInProgress.has(refId)) return;
			if (followUpTooSoon(message.author.id)) return message.react("⏳").catch(() => {});
			if (!config.OPENROUTER_KEY) return message.reply(AI_NOT_SET_UP).catch(console.error);
			const limitMessage = checkDailyLimit(message.author.id);
			if (limitMessage) return message.reply(limitMessage).catch(console.error);
			client.askFollowUpInProgress.add(refId);
			const typingInterval = setInterval(() => {
				message.channel.sendTyping();
			}, 5000);
			try {
				const conversation = [...askData];
				conversation.push({ role: "user", content: message.content });

				const gptResponse = await createCompletion(client, { model: client.modelName, messages: conversation, guild: message.guild })
					.catch((err) => {
						console.error("OpenAI API error:", err);
						return null;
					});

				clearInterval(typingInterval);

				if (!gptResponse) {
					message.reply("An error occurred or was rate limited.").catch(console.error);
					return;
				}

				const answer = gptResponse.choices[0].message.content;
				let replyContent = sanitizeReplyContent(showNames(answer, client, message.guild));
				if (replyContent.length > 2000) replyContent = replyContent.substring(0, 1997) + "...";

				const botReply = await message.reply({ content: replyContent, fetchReply: true });
				conversation.push({ role: "assistant", content: answer });
				await db.set(`ask.${botReply.id}`, trimConversation(conversation));
			} catch (error) {
				clearInterval(typingInterval);
				console.error("Error in ask follow-up:", error);
				message.reply("An error occurred while processing your request.").catch(console.error);
			} finally {
				client.askFollowUpInProgress.delete(refId);
			}
			return;
		}

		const conversationData = await db.get(refId);
		if (conversationData) {
			if (client.summarizeFollowUpInProgress.has(refId)) return;
			if (followUpTooSoon(message.author.id)) return message.react("⏳").catch(() => {});
			if (!config.OPENROUTER_KEY) return message.reply(AI_NOT_SET_UP).catch(console.error);
			const limitMessage = checkDailyLimit(message.author.id);
			if (limitMessage) return message.reply(limitMessage).catch(console.error);
			client.summarizeFollowUpInProgress.add(refId);
			const typingInterval = setInterval(() => {
				message.channel.sendTyping();
			}, 5000);

			try {
				var conversation = conversationData;

				conversation.push({
					role: "user",
					content: `<@${message.author.id}>: ${message.content}`,
				});

				const gptResponse = await createCompletion(client, { model: client.modelName, messages: conversation, guild: message.guild })
					.catch((err) => {
						console.error("OpenAI API error:", err);
						return null;
					});

				clearInterval(typingInterval);

				if (!gptResponse) {
					message.reply("An error occurred or was rate limited.").catch(console.error);
					return;
				}

				const answer = gptResponse.choices[0].message.content;
				const summarizeReplyContent = sanitizeReplyContent(showNames(answer, client, message.guild)).slice(0, 2000);
				let botReply = await message.reply({ content: summarizeReplyContent, fetchReply: true });

				conversation.push({
					role: "assistant",
					content: answer,
				});

				await db.set(botReply.id, trimConversation(conversation));
			} catch (error) {
				clearInterval(typingInterval);
				console.error("Error in summarize follow-up:", error);
				message.reply("An error occurred while processing your request.").catch(console.error);
			} finally {
				client.summarizeFollowUpInProgress.delete(refId);
			}
		}
	}

	// let messageArray = message.content.split(" ");
	// let hasPrefix = messageArray[0][0] === prefix;

	// When F phrases are detected bot will auto send "F" in response (Cooldown of 15s)
	const f_arr = ["f in the chat", "f in chat"];
	if (message.content.toLowerCase() == "f" || f_arr.some((f) => message.content.toLowerCase().includes(f))) {
		const fCooldown = await db.get("F_cooldown");
		if (fCooldown && Date.now() - fCooldown < 15000) return;
		await db.set("F_cooldown", Date.now());
		message.channel.send("F");
	}

	// When GG phrases are detected bot will auto send "GG" in response (Cooldown of 15s)
	const gg_arr = ["gg in the chat", "gg in chat"];
	if (message.content.toLowerCase() == "gg" || gg_arr.some((gg) => message.content.toLowerCase().includes(gg))) {
		const ggCooldown = await db.get("gg_cooldown");
		if (ggCooldown && Date.now() - ggCooldown < 15000) return;
		await db.set("gg_cooldown", Date.now());
		message.channel.send("gg");
	}

	// Logic for channel message streaks
	// If a specific message in a certain channel is repeated at least 3 times it becomes a streak
	// The 'lastmsg' and 'msgcount' are nested Maps within a larger client.counter Map
	// Each channel is given a Map to account for streaks using their channel id
	if (message.content != "") {
		if (!client.counter.get(message.channel.id)) {
			let obj = new Map();
			obj.set("lastmsg", message.content.toLowerCase());
			obj.set("msgcount", 0);
			client.counter.set(message.channel.id, obj);
		} else {
			let msgCount = client.counter.get(message.channel.id).get("msgcount");
			let msgDuped = client.counter.get(message.channel.id).get("lastmsg");
			if (message.content.toLowerCase() == msgDuped.toLowerCase()) {
				client.counter.get(message.channel.id).set("msgcount", msgCount + 1);
			} else if (msgCount >= 2) {
				client.counter.get(message.channel.id).set("lastmsg", message.content);
				client.counter.get(message.channel.id).set("msgcount", 0);
				message.channel.send({
					content: `**${msgCount + 1}X Streak** for message: "${msgDuped}" broken by <@${message.author.id}>`,
					allowedMentions: { users: [message.author.id] },
				});
			} else {
				client.counter.get(message.channel.id).set("lastmsg", message.content);
				client.counter.get(message.channel.id).set("msgcount", 0);
			}
		}
	}
});

// Logic for logging message edits and populating a Map tied to message id
// Map holds message id as key and stores an embed as value
// Messages that have been edited multiple times have multiple embeds meant for pagination
// See commands/log.js for details on how embeds are processed and outputted
// client.on("messageUpdate", (oldMessage, newMessage) => {
//   if (oldMessage.author.bot || oldMessage.channel.type === "dm") return;

//   messageHistory = client.logs.get(oldMessage.id);

//   let embed = new Discord.EmbedBuilder()
//     .setDescription(`From <@${oldMessage.author.id}> \n [Source](${oldMessage.url})`)
//     .addFields([
//       { name: "Old:", value: oldMessage.content },
//       { name: "New:", value: newMessage.content },
//     ])
//     .setColor("Red")
//     .setTimestamp();

//   if (!messageHistory) messageHistory = [];

//   embed.setTitle(`Logged Edit #${messageHistory.length + 1}`);
//   messageHistory.push(embed);
//   let id = oldMessage.id;
//   client.logs.set(id, messageHistory);
// });

client.on("guildCreate", async (guild) => {
	console.log(`Bot added to guild ${guild.name}.`);
});

client.on("guildDelete", async (guild) => {
	console.log(`Bot removed from guild ${guild.name}.`);
});

process.on("unhandledRejection", (error) => {
	console.error("Unhandled promise rejection:", error);
});

process.on("uncaughtException", (error) => {
	console.error("Uncaught exception:", error);
});

client.login(token);
