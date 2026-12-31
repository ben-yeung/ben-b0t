const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const colors = require("../colors.json");
const { startButtonSession } = require("../utils/buttonSession");

function buildPage(user, url, button) {
	const embed = new EmbedBuilder().setTitle(`${user.username}'s Profile Picture`).setURL(url).setImage(url).setColor(colors.green_light).setTimestamp();
	return { embeds: [embed], components: button ? [new ActionRowBuilder().addComponents(button)] : [] };
}

module.exports = {
	createdAt: "2022-12-02",
	data: new SlashCommandBuilder()
		.setName("avatar")
		.setDescription("Returns the avatar image of a given user")
		.addUserOption((option) => option.setName("user").setDescription("Who do you request?").setRequired(true)),
	options: "[user]",
	async execute(interaction, args, client) {
		const user = interaction.options.getUser("user");
		const serverURL = interaction.options.getMember("user")?.avatarURL({ size: 1024 }); // null without a server-specific avatar

		const toggle = (label, id) => new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(ButtonStyle.Primary);
		const globalPage = buildPage(user, user.displayAvatarURL({ size: 1024 }), serverURL && toggle("Show Server PFP", "avatarToggleServer"));
		await interaction.reply(globalPage);
		if (!serverURL) return;

		const serverPage = buildPage(user, serverURL, toggle("Show Global PFP", "avatarToggleGlobal"));
		const message = await interaction.fetchReply();
		startButtonSession(interaction, message, (btn) => btn.update(btn.customId === "avatarToggleServer" ? serverPage : globalPage));
	},
};
