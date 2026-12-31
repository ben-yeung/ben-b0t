const { SlashCommandBuilder, EmbedBuilder, InteractionContextType } = require("discord.js");
const config = require("../config");
const colors = require("../colors.json");

const MAX_FIELD = 1024;

// Highest role first, leaving out @everyone and any in EXCLUDED_ROLES. Long lists end with "and X more".
function listRoles(member) {
	const roles = [...member.roles.cache.values()]
		.filter((role) => role.id !== member.guild.id && !config.EXCLUDED_ROLES.includes(role.id))
		.sort((a, b) => b.position - a.position)
		.map((role) => `${role}`);
	const shown = [...roles];
	const text = () => [...shown, shown.length < roles.length && `and ${roles.length - shown.length} more`].filter(Boolean).join(" ");
	while (text().length > MAX_FIELD) shown.pop();
	return text() || "None";
}

const ago = (timestamp) => `<t:${Math.floor(timestamp / 1000)}:R>`;

module.exports = {
	createdAt: "2022-12-03",
	updatedAt: "2026-12-30",
	data: new SlashCommandBuilder()
		.setName("userinfo")
		.setDescription("Fetches user's information relevant to the server/account.")
		.setContexts(InteractionContextType.Guild)
		.addUserOption((option) => option.setName("user").setDescription("Who would you like to query?").setRequired(true)),
	options: "[user]",
	async execute(interaction, args, client) {
		const user = interaction.options.getUser("user");
		const member = interaction.options.getMember("user"); // null if they aren't in the server

		const embed = new EmbedBuilder()
			.setTitle(user.tag)
			.setThumbnail(user.displayAvatarURL({ size: 512 }))
			.setDescription(`ID: ${user.id}${member ? "" : "\nNot in this server"}`)
			.setColor(colors.cyan);
		if (member) embed.addFields([{ name: "Roles", value: listRoles(member) }]);
		if (member?.joinedTimestamp) embed.addFields([{ name: "Member Since", value: ago(member.joinedTimestamp), inline: true }]);
		embed.addFields([{ name: "Account Created", value: ago(user.createdTimestamp), inline: true }]);

		return interaction.reply({ embeds: [embed] });
	},
};
