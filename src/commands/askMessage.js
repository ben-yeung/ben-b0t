const { ContextMenuCommandBuilder, ApplicationCommandType, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder } = require("discord.js");
const config = require("../config");
const { notConfigured } = require("../utils/featureGate");
const { getImageUrlFromMessage } = require("../utils/getImageUrl");

const ASK_ABOUT_MESSAGE_MODAL_ID = "ask-about-message";
const PENDING_EXPIRY_MS = 5 * 60 * 1000;

module.exports = {
	createdAt: "2026-03-12",
	data: new ContextMenuCommandBuilder().setName("Ask about this message").setType(ApplicationCommandType.Message),
	async execute(interaction, args, client) {
		if (!config.OPENROUTER_KEY) {
			return notConfigured(interaction, {
				command: "Ask about this message",
				description: "Ask the bot an AI-powered question about a message.",
				envVar: "OPENROUTER_KEY",
			});
		}
		const message = interaction.targetMessage;
		const messageText = (message.content && message.content.trim()) || undefined;
		const imageUrl = getImageUrlFromMessage(message);

		if (!client.pendingAskMessage) client.pendingAskMessage = new Map();
		client.pendingAskMessage.set(interaction.user.id, {
			imageUrl,
			messageText,
			createdAt: Date.now(),
		});

		const modal = new ModalBuilder().setCustomId(ASK_ABOUT_MESSAGE_MODAL_ID).setTitle("Ask about this message");
		const row = new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("question").setLabel("What do you want to ask?").setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1000));
		modal.addComponents(row);
		await interaction.showModal(modal);
	},
};

function getPendingAndClean(client, userId) {
	if (!client.pendingAskMessage) return null;
	const pending = client.pendingAskMessage.get(userId);
	if (!pending) return null;
	if (Date.now() - pending.createdAt > PENDING_EXPIRY_MS) {
		client.pendingAskMessage.delete(userId);
		return null;
	}
	client.pendingAskMessage.delete(userId);
	return pending;
}

module.exports.ASK_ABOUT_MESSAGE_MODAL_ID = ASK_ABOUT_MESSAGE_MODAL_ID;
module.exports.getPendingAndClean = getPendingAndClean;
