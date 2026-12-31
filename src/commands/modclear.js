const { SlashCommandBuilder, InteractionContextType, MessageFlags, PermissionFlagsBits } = require("discord.js");
const { clearMessages } = require("../utils/clearMessages");

module.exports = {
	createdAt: "2022-12-02",
	updatedAt: "2026-12-30",
	data: new SlashCommandBuilder()
		.setName("modclear")
		.setDescription("Clears the last X messages in a channel. [Admin Only]")
		.setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
		.setContexts(InteractionContextType.Guild)
		.addIntegerOption((option) => option.setName("amount").setDescription("Number of messages to delete (1-100)").setRequired(true).setMinValue(1).setMaxValue(100))
		.addUserOption((option) => option.setName("user").setDescription("Only delete messages from this person").setRequired(false)),
	options: "[amount] (user) (admin only)",
	async execute(interaction, args, client) {
		if (!interaction.channel.permissionsFor(interaction.member).has(PermissionFlagsBits.Administrator)) {
			return interaction.reply({ content: "Sorry you can't use that!", flags: MessageFlags.Ephemeral });
		}
		const user = interaction.options.getUser("user");
		return clearMessages(interaction, interaction.options.getInteger("amount"), (message) => !user || message.author.id === user.id);
	},
};
