const { SlashCommandBuilder, InteractionContextType } = require("discord.js");
const { clearMessages } = require("../utils/clearMessages");

module.exports = {
	createdAt: "2022-12-02",
	updatedAt: "2026-12-30",
	data: new SlashCommandBuilder()
		.setName("clear")
		.setDescription("Clear my last X messages from chat.")
		.setContexts(InteractionContextType.Guild)
		.addIntegerOption((option) => option.setName("amount").setDescription("Number of messages to delete (1-100)").setRequired(true).setMinValue(1).setMaxValue(100)),
	options: "[amount]",
	async execute(interaction, args, client) {
		return clearMessages(interaction, interaction.options.getInteger("amount"), (message) => message.author.id === interaction.user.id);
	},
};
