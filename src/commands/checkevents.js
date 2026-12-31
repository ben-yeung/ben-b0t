const { SlashCommandBuilder } = require("@discordjs/builders");
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, PermissionFlagsBits, InteractionContextType } = require("discord.js");
const config = require("../config");
const { notConfigured } = require("../utils/featureGate");
const { fetchTodaysEvents, buildEventEmbeds } = require("../utils/calendar");

module.exports = {
	createdAt: "2026-06-15",
	updatedAt: "2026-12-30",
	data: new SlashCommandBuilder()
		.setName("checkevents")
		.setDescription("Preview today's Google Calendar events and send to announcements. [Admin Only]")
		.setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
		.setContexts(InteractionContextType.Guild),
	async execute(interaction, args, client) {
		if (!interaction.channel.permissionsFor(interaction.member).has(PermissionFlagsBits.Administrator)) {
			return interaction.reply({
				content: "Sorry you can't use that!",
				flags: MessageFlags.Ephemeral,
			});
		}

		if (!config.calendarEnabled) {
			return notConfigured(interaction, {
				command: "checkevents",
				description: "Preview today's Google Calendar events and send them to announcements.",
				envVar: config.missingCalendar,
			});
		}

		await interaction.deferReply({ flags: MessageFlags.Ephemeral });

		try {
			const events = await fetchTodaysEvents(client.calendar);

			if (!events || !events.length) {
				return interaction.editReply({ content: "No events found for today." });
			}

			const embeds = buildEventEmbeds(events);
			const row = new ActionRowBuilder().addComponents(
				new ButtonBuilder()
					.setCustomId("calendar_send_announcements")
					.setLabel("Send to #announcements")
					.setStyle(ButtonStyle.Primary)
			);

			await interaction.editReply({ embeds, components: [row] });
		} catch (err) {
			console.error("Error in /checkevents:", err);
			await interaction.editReply({ content: "Failed to fetch events. Check the console." });
		}
	},
};
