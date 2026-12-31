const { SlashCommandBuilder, MessageFlags, PermissionFlagsBits } = require("discord.js");
const { parseWhen } = require("../utils/parseWhen");
const { TIME_ZONE_NAME } = require("../utils/timeZone");
const { addReminder, listReminders } = require("../utils/reminders");

const MIN_MS = 10 * 1000;
const MAX_MS = 366 * 24 * 60 * 60 * 1000;
const MAX_PER_CHANNEL = 5; // per person; /reminders fits one delete button for each
const MAX_PER_USER = 25;

function canPostIn(interaction) {
	if (!interaction.inGuild()) return true;
	const needed = interaction.channel?.isThread() ? PermissionFlagsBits.SendMessagesInThreads : PermissionFlagsBits.SendMessages;
	return interaction.appPermissions.has([PermissionFlagsBits.ViewChannel, needed]);
}

// Sets a reminder from a time such as "2h" or "tomorrow at 5pm" and tells the person how it went.
// Also used by "Remind me about this".
async function setReminder(interaction, when, text) {
	// Replies are only visible to the person using the command; the reminder itself is public
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	const reply = (content) => interaction.editReply({ content, allowedMentions: { parse: [] } });

	const now = Date.now();
	const dueAt = parseWhen(when, now);
	if (!dueAt) return reply("I couldn't read that time. Try something like `10m`, `1h30m`, `3 days`, `1 month`, `5pm`, `tomorrow` or `friday at 5:30pm`.");
	if (dueAt <= now) return reply(`That time has already passed (I go by ${TIME_ZONE_NAME}).`);
	if (dueAt - now < MIN_MS || dueAt - now > MAX_MS) return reply("Reminders can be set from 10 seconds up to 1 year ahead.");
	if (!canPostIn(interaction)) return reply("I can't send messages in this channel, so I couldn't remind you here.");

	const reminders = await listReminders(interaction.user.id);
	if (reminders.filter((r) => r.channelId === interaction.channelId).length >= MAX_PER_CHANNEL) {
		return reply(`You already have ${MAX_PER_CHANNEL} reminders in this channel. Delete one with \`/reminders\` first.`);
	}
	if (reminders.length >= MAX_PER_USER) return reply(`You already have ${MAX_PER_USER} reminders across all channels. Delete one with \`/reminders\` first.`);

	await addReminder({ userId: interaction.user.id, channelId: interaction.channelId, text, dueAt });
	const due = Math.floor(dueAt / 1000);
	return reply(`Got it, I'll remind you here <t:${due}:R> (<t:${due}:f>): ${text}`);
}

module.exports = {
	createdAt: "2026-12-23",
	updatedAt: "2026-12-30",
	setReminder,
	data: new SlashCommandBuilder()
		.setName("remind")
		.setDescription("Set a reminder and get pinged in this channel when it's time.")
		.addStringOption((option) => option.setName("when").setDescription(`e.g. 10m, 3 days, 1 month, 5pm, tomorrow, friday at 5:30pm (${TIME_ZONE_NAME})`).setRequired(true).setMaxLength(50))
		.addStringOption((option) => option.setName("message").setDescription("What should I remind you about?").setRequired(true).setMaxLength(1000)),
	options: "[when] [message]",
	async execute(interaction, args, client) {
		return setReminder(interaction, interaction.options.getString("when"), interaction.options.getString("message"));
	},
};
