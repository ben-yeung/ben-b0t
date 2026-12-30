const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const colors = require("../colors.json");

// The "Not what you meant?" button and the list of other matches it switches the embed to.
// Button ids: alt_show opens the list, alt_back returns, alt_<i> picks result i.
const alternativesButton = () => new ButtonBuilder().setCustomId("alt_show").setLabel("Not what you meant?").setStyle(ButtonStyle.Secondary);

// results is a list of { title, description? } and current is the index of the one being shown.
// Leave current out when nothing matched and there's no result to go back to.
// Buttons only fit five to a row, so at most five are listed.
function buildAlternatives(results, current, title = "Did you mean one of these?") {
	const others = results.map((result, i) => ({ ...result, id: `alt_${i}` })).filter((_, i) => i !== current).slice(0, 5);
	const lines = others.map(({ title, description }, i) => `**${i + 1}.** ${title.slice(0, 200)}${description ? `\n-# ${description.slice(0, 150)}` : ""}`);
	const embed = new EmbedBuilder().setTitle(title).setColor(colors.blue_light).setDescription(lines.join("\n"));
	const numbers = others.map(({ id }, i) => new ButtonBuilder().setCustomId(id).setLabel(`${i + 1}`).setStyle(ButtonStyle.Primary));
	const back = new ButtonBuilder().setCustomId("alt_back").setLabel("Back").setStyle(ButtonStyle.Secondary);
	const components = [new ActionRowBuilder().addComponents(numbers)];
	if (current !== undefined) components.push(new ActionRowBuilder().addComponents(back));
	return { embeds: [embed], components };
}

module.exports = { alternativesButton, buildAlternatives };
