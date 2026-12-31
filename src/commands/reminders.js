const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require("discord.js");
const config = require("../config");
const { removeReminder, listReminders } = require("../utils/reminders");
const { startButtonSession } = require("../utils/buttonSession");
const { emoji } = require("../utils/emojis");

const MAX_SHOWN = 5; // one row of buttons, and /remind allows no more than this per channel
const shorten = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

// The person's reminders in this channel, each with a numbered delete button
async function buildList({ user, channelId }) {
	const all = await listReminders(user.id);
	const here = all.filter((r) => r.channelId === channelId).slice(0, MAX_SHOWN);
	const elsewhere = all.filter((r) => r.channelId !== channelId).length;

	const lines = here.map(({ text, dueAt }, i) => {
		const due = Math.floor(dueAt / 1000);
		return `**${i + 1}.** ${shorten(text.replace(/\s+/g, " "), 200)}\n-# <t:${due}:R> · <t:${due}:f>`;
	});
	const embed = new EmbedBuilder()
		.setTitle("Your reminders in this channel")
		.setColor(config.COLOR_SCHEME)
		.setDescription(lines.join("\n\n") || "Nothing set here. Add one with `/remind`.");
	if (elsewhere) embed.setFooter({ text: `You have ${elsewhere} more in other channels. Run /reminders there to see them.` });

	const buttons = here.map(({ id }, i) => new ButtonBuilder().setCustomId(`delete_${id}`).setLabel(`${i + 1}`).setEmoji(emoji("delete")).setStyle(ButtonStyle.Danger));
	return { embeds: [embed], components: buttons.length ? [new ActionRowBuilder().addComponents(buttons)] : [] };
}

module.exports = {
	createdAt: "2026-12-24",
	data: new SlashCommandBuilder().setName("reminders").setDescription("See your reminders in this channel and delete any you don't need."),
	options: "",
	async execute(interaction, args, client) {
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });
		const list = await buildList(interaction);
		const message = await interaction.editReply(list);
		if (!list.components.length) return;

		startButtonSession(interaction, message, async (btn) => {
			await removeReminder(btn.customId.slice("delete_".length)); // does nothing if it already went off
			await btn.update(await buildList(interaction));
		});
	},
};
