const { ContextMenuCommandBuilder, ApplicationCommandType, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, messageLink } = require("discord.js");
const { setReminder } = require("./remind.js");

const REMIND_MODAL_PREFIX = "remind-message:"; // followed by the message's id
const MAX_PREVIEW = 100;

module.exports = {
	createdAt: "2026-12-30",
	data: new ContextMenuCommandBuilder().setName("Remind me about this").setType(ApplicationCommandType.Message),
	async execute(interaction, args, client) {
		const when = new TextInputBuilder().setCustomId("when").setLabel("When?").setPlaceholder("e.g. 2h, tomorrow, friday at 5:30pm").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(50);
		const note = new TextInputBuilder().setCustomId("note").setLabel("Note (optional)").setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(500);
		const modal = new ModalBuilder().setCustomId(`${REMIND_MODAL_PREFIX}${interaction.targetId}`).setTitle("Remind me about this");
		modal.addComponents(new ActionRowBuilder().addComponents(when), new ActionRowBuilder().addComponents(note));
		await interaction.showModal(modal);
	},
};

// Runs when the form above is submitted
async function handleRemindModal(interaction) {
	const messageId = interaction.customId.slice(REMIND_MODAL_PREFIX.length);
	const link = interaction.guildId ? messageLink(interaction.channelId, messageId, interaction.guildId) : messageLink(interaction.channelId, messageId);
	const note = interaction.fields.getTextInputValue("note").trim();

	// Without a note, show the start of the message if it's still in memory
	const content = interaction.channel?.messages.cache.get(messageId)?.content.replace(/\s+/g, " ").trim() ?? "";
	const preview = content.length > MAX_PREVIEW ? `${content.slice(0, MAX_PREVIEW - 1)}…` : content;
	const text = note || (preview && `"${preview}"`) || "this message";
	return setReminder(interaction, interaction.fields.getTextInputValue("when"), `${text} ${link}`);
}

module.exports.REMIND_MODAL_PREFIX = REMIND_MODAL_PREFIX;
module.exports.handleRemindModal = handleRemindModal;
