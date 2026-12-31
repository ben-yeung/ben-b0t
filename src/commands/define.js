const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const config = require("../config");
const { notConfigured } = require("../utils/featureGate");
const { getJson } = require("../utils/getJson");
const colors = require("../colors.json");

const API = "https://www.dictionaryapi.com/api/v3/references/collegiate/json/";
const MAX_ENTRIES = 5;
const MAX_SUGGESTIONS = 5;

const headword = (entry) => entry.hwi.hw.replaceAll("*", ""); // asterisks mark syllables

// The first match and any others spelled the same, such as "bank" the noun and "bank" the verb
function pickEntries(results) {
	const entries = results.filter((entry) => entry.fl && entry.shortdef?.length);
	const same = entries.filter((entry) => headword(entry).toLowerCase() === headword(entries[0]).toLowerCase());
	return same.slice(0, MAX_ENTRIES);
}

module.exports = {
	createdAt: "2022-12-02",
	updatedAt: "2026-12-30",
	data: new SlashCommandBuilder()
		.setName("define")
		.setDescription("Defines a word or phrase from the Webster Dictionary")
		.addStringOption((option) => option.setName("word").setDescription("A word or phrase, e.g. ice cream").setRequired(true).setMaxLength(100)),
	options: "[word]",
	async execute(interaction, args, client) {
		if (!config.WEBSTER_KEY) {
			return notConfigured(interaction, {
				command: "define",
				description: "Define a word using the Merriam-Webster dictionary.",
				envVar: "WEBSTER_KEY",
			});
		}
		const word = interaction.options.getString("word").trim();
		await interaction.deferReply();

		let results;
		try {
			results = await getJson(API + encodeURIComponent(word), { key: config.WEBSTER_KEY });
		} catch (error) {
			console.error("Define error:", error.message);
			return interaction.editReply("Something went wrong while looking that up. Try again in a bit.");
		}

		// With no match the API returns a list of similar words instead of entries
		if (typeof results[0] === "string") {
			const suggestions = results.slice(0, MAX_SUGGESTIONS).map((suggestion) => `**${suggestion}**`);
			return interaction.editReply(`Could not find any results. Did you mean ${suggestions.join(", ")}?`);
		}
		const entries = pickEntries(results);
		if (!entries.length) return interaction.editReply("Could not find any results. Try using other forms of the word.");

		const embed = new EmbedBuilder()
			.setTitle(headword(entries[0]))
			.setColor(colors.gold)
			.addFields(entries.map(({ fl, shortdef }) => ({ name: fl, value: shortdef.map((definition, i) => `(${i + 1}) ${definition}`).join("\n").slice(0, 1024) })));
		return interaction.editReply({ embeds: [embed] });
	},
};
