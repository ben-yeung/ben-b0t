const { SlashCommandBuilder, EmbedBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder, MessageFlags } = require("discord.js");
const config = require("../config");
const { searchImages } = require("../utils/imageSearch");
const { startButtonSession } = require("../utils/buttonSession");
const { emoji } = require("../utils/emojis");

const COOLDOWN_MS = 10000;
const cooldowns = new Map(); // user id -> time of their last search

const INTROS = ["Searching the web for", "Scouring the web for", "Researching scholarly articles for", "Surfing the web for", "Checking a picture book for", "Feeling lucky? Looking for", "Hey Alexa, what is a", "Hey Siri, what is a", "Asking a professor for"];

function buildPage({ query, provider, images, index }) {
	const image = images[index];
	const embed = new EmbedBuilder()
		.setTitle(`Results for '${query}'`)
		.setColor(config.COLOR_SCHEME)
		.setImage(image.url)
		.setFooter({ text: `${index + 1} of ${images.length} | ${provider}` })
		.setTimestamp();

	const row = new ActionRowBuilder().addComponents(
		new ButtonBuilder().setLabel("Prev").setCustomId("find_prev").setStyle(ButtonStyle.Primary).setDisabled(index === 0),
		new ButtonBuilder().setLabel("Next").setCustomId("find_next").setStyle(ButtonStyle.Primary).setDisabled(index === images.length - 1),
		new ButtonBuilder().setLabel("Source").setURL(image.source).setStyle(ButtonStyle.Link),
		new ButtonBuilder().setLabel("Close").setCustomId("find_close").setStyle(ButtonStyle.Danger),
	);

	return { content: "", embeds: [embed], components: [row] };
}

module.exports = {
	createdAt: "2022-12-02",
	updatedAt: "2026-12-23",
	data: new SlashCommandBuilder()
		.setName("find")
		.setDescription("Search the web for images.")
		.addStringOption((option) => option.setName("query").setDescription("What would you like to see today?").setRequired(true).setMaxLength(200)),
	options: "[query]",
	async execute(interaction, args, client) {
		const author = interaction.user;
		const remaining = COOLDOWN_MS - (Date.now() - (cooldowns.get(author.id) ?? 0));
		if (remaining > 0) {
			return interaction.reply({
				content: `Please close your most recent find command or wait ${Math.ceil(remaining / 1000)}s before starting another query!`,
				flags: MessageFlags.Ephemeral,
			});
		}
		cooldowns.set(author.id, Date.now());

		const query = interaction.options.getString("query");
		const intro = INTROS[Math.floor(Math.random() * INTROS.length)];
		await interaction.reply({ content: `${intro} \`${query}\` ${emoji("loading")}`, allowedMentions: { parse: [] } });

		let results;
		try {
			results = await searchImages(query);
		} catch (error) {
			console.error("Find image search error:", error.message);
			cooldowns.delete(author.id);
			return interaction.editReply({ content: "Something went wrong while fetching images. Try again in a bit." });
		}

		if (!results.images.length) {
			cooldowns.delete(author.id);
			return interaction.editReply({ content: "No images found with these keywords. It might be NSFW 😳" });
		}

		const page = { query, ...results, index: 0 };
		const message = await interaction.editReply(buildPage(page));

		const onClick = async (btn) => {
			const step = btn.customId === "find_next" ? 1 : -1;
			page.index = Math.min(Math.max(page.index + step, 0), page.images.length - 1);
			await btn.update(buildPage(page));
		};
		// Keep the source link once the paging buttons stop working
		const sourceOnly = () => ({ components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setLabel("Source").setURL(page.images[page.index].source).setStyle(ButtonStyle.Link))] });

		startButtonSession(interaction, message, onClick, sourceOnly).on("end", (_, reason) => {
			if (reason === "closed") cooldowns.delete(author.id);
		});
	},
};
