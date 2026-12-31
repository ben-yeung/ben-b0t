const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const colors = require("../colors.json");
const { getJson } = require("../utils/getJson");
const { startButtonSession } = require("../utils/buttonSession");
const { alternativesButton, buildAlternatives } = require("../utils/alternatives");

const MAX_PAGES = 6; // the article shown plus up to five alternatives
const MAX_EXTRACT = 600;

const articleUrl = (title) => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`;

// Gets the best matches with their intros in a single request, so switching articles needs no more
async function searchArticles(topic) {
	const data = await getJson("https://en.wikipedia.org/w/api.php", {
		action: "query",
		format: "json",
		formatversion: 2,
		generator: "search",
		gsrsearch: topic,
		gsrlimit: MAX_PAGES,
		prop: "extracts|pageimages|description|pageprops",
		ppprop: "disambiguation",
		exintro: 1,
		explaintext: 1,
		exlimit: MAX_PAGES,
		piprop: "thumbnail",
		pithumbsize: 400,
		pilimit: MAX_PAGES,
	});
	if (data.error) throw new Error(`Wikipedia: ${data.error.info}`);
	const isDisambiguation = (page) => page.pageprops?.disambiguation !== undefined; // "X may refer to" pages go last
	return (data.query?.pages ?? []).sort((a, b) => isDisambiguation(a) - isDisambiguation(b) || a.index - b.index);
}

// Cuts long text at the end of a sentence if there's one late enough, otherwise at a word
function shorten(text) {
	if (text.length <= MAX_EXTRACT) return text;
	const cut = text.slice(0, MAX_EXTRACT);
	const sentenceEnd = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(".\n"));
	return sentenceEnd > MAX_EXTRACT / 2 ? cut.slice(0, sentenceEnd + 1) : `${cut.replace(/\s+\S*$/, "")}…`;
}

function buildArticle({ title, description, extract, thumbnail }, hasAlternatives) {
	const text = extract?.trim() ? shorten(extract.trim()).replace(/\n+/g, "\n\n") : "No summary available.";
	const embed = new EmbedBuilder()
		.setTitle(title)
		.setURL(articleUrl(title))
		.setColor(colors.blue_light)
		.setDescription(description ? `-# ${description}\n\n${text}` : text)
		.setFooter({ text: "Wikipedia, CC BY-SA 4.0" });
	if (thumbnail) embed.setThumbnail(thumbnail.source);

	const buttons = [new ButtonBuilder().setLabel("Read more").setURL(articleUrl(title)).setStyle(ButtonStyle.Link)];
	if (hasAlternatives) buttons.push(alternativesButton());
	return { embeds: [embed], components: [new ActionRowBuilder().addComponents(buttons)] };
}

module.exports = {
	createdAt: "2026-12-23",
	data: new SlashCommandBuilder()
		.setName("wiki")
		.setDescription("Get a quick summary of a topic from Wikipedia.")
		.addStringOption((option) => option.setName("topic").setDescription("What do you want to know about?").setRequired(true).setMaxLength(200)),
	options: "[topic]",
	async execute(interaction, args, client) {
		const topic = interaction.options.getString("topic");
		await interaction.deferReply();

		let pages;
		try {
			pages = await searchArticles(topic);
		} catch (error) {
			console.error("Wiki error:", error.message);
			return interaction.editReply("Something went wrong while checking Wikipedia. Try again in a bit.");
		}
		if (!pages.length) {
			return interaction.editReply({ content: `I couldn't find a Wikipedia article for **${topic}**.`, allowedMentions: { parse: [] } });
		}

		let index = 0;
		const message = await interaction.editReply(buildArticle(pages[index], pages.length > 1));
		if (pages.length === 1) return;

		const onClick = (btn) => {
			if (btn.customId === "alt_show") return btn.update(buildAlternatives(pages, index));
			if (btn.customId !== "alt_back") index = Number(btn.customId.split("_")[1]);
			return btn.update(buildArticle(pages[index], true));
		};
		startButtonSession(interaction, message, onClick, () => buildArticle(pages[index], false));
	},
};
