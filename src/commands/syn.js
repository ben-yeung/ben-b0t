const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const { getJson } = require("../utils/getJson");

const MAX_WORDS = 30;

// https://www.datamuse.com/api - free, no key. rel_syn = strict synonyms, ml = similar meaning.
async function lookup(relation, word) {
	const results = await getJson("https://api.datamuse.com/words", { [relation]: word, max: MAX_WORDS });
	return results.map((r) => r.word);
}

module.exports = {
	createdAt: "2022-12-03",
	data: new SlashCommandBuilder()
		.setName("syn")
		.setDescription("Fetch synonyms for a given word")
		.addStringOption((option) => option.setName("word").setDescription("Word to lookup in thesaurus").setRequired(true).setMaxLength(100)),
	options: "[word]",
	async execute(interaction, args, client) {
		const word = interaction.options.getString("word").trim();
		await interaction.deferReply();

		try {
			let label = "Synonyms";
			let words = await lookup("rel_syn", word);
			if (!words.length) {
				label = "No exact synonyms, but these are related";
				words = await lookup("ml", word);
			}
			if (!words.length) {
				return interaction.editReply({ content: `I couldn't find anything for **${word}**.`, allowedMentions: { parse: [] } });
			}

			const embed = new EmbedBuilder()
				.setTitle(word)
				.setColor("Orange")
				.addFields([{ name: label, value: words.join(", ").slice(0, 1024) }]);
			return interaction.editReply({ embeds: [embed] });
		} catch (error) {
			console.error("Synonym lookup error:", error.message);
			return interaction.editReply("Something went wrong while looking that up. Try again in a bit.");
		}
	},
};
