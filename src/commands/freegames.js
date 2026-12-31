const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const config = require("../config");
const { getJson } = require("../utils/getJson");
const { TIME_ZONE } = require("../utils/timeZone");

const MAX_GAMES = 10;
const STORES = { "Epic Games Store": "Epic", Steam: "Steam", GOG: "GOG" };

// "$19.99" -> 19.99. Games with no listed price ("N/A") count as 0, so they go last.
const priceOf = ({ worth }) => Number(worth?.replace(/[^\d.]/g, "")) || 0;

function formatGame({ title, worth, platforms, end_date, open_giveaway_url }) {
	const name = title.replace(/\s*\([^)]*\)/g, "").replace(/\s*giveaway\s*$/i, "").trim();
	const stores = Object.keys(STORES).filter((s) => platforms.includes(s)).map((s) => STORES[s]);
	// end_date has no time zone, so only show the day
	const ends = /^\d{4}-(\d\d)-(\d\d)/.exec(end_date);
	const details = [stores.join(" / "), worth !== "N/A" && `~~${worth}~~ Free`, ends ? `until ${Number(ends[1])}/${Number(ends[2])}` : "no end date listed"];
	return `**[${name}](${open_giveaway_url})**\n${details.filter(Boolean).join(" | ")}`;
}

module.exports = {
	createdAt: "2026-12-23",
	updatedAt: "2026-12-31",
	data: new SlashCommandBuilder().setName("freegames").setDescription("See which PC games are free to keep right now on Epic, Steam and GOG."),
	options: "",
	async execute(interaction, args, client) {
		await interaction.deferReply();
		try {
			// https://www.gamerpower.com/api-read - free, no key, asks for a credit link
			const results = await getJson("https://www.gamerpower.com/api/filter", { platform: "epic-games-store.steam.gog", type: "game", "sort-by": "popularity" });
			// With no matches the API returns a status object instead of a list
			const games = Array.isArray(results) ? results.filter((g) => g.status === "Active") : [];
			games.sort((a, b) => priceOf(b) - priceOf(a)); // equal prices stay in order of popularity
			if (!games.length) return interaction.editReply("No free games on Epic, Steam or GOG right now. Check back soon!");

			const today = new Date().toLocaleDateString("en-US", { timeZone: TIME_ZONE, month: "2-digit", day: "2-digit", year: "2-digit" });
			const embed = new EmbedBuilder()
				.setTitle(`Free Games as of ${today}`)
				.setColor(config.COLOR_SCHEME)
				.setDescription(games.slice(0, MAX_GAMES).map(formatGame).join("\n\n"))
				.setImage(games[0].image)
				.setFooter({ text: `${games.length > MAX_GAMES ? `Top ${MAX_GAMES} of ${games.length} | ` : ""}Data from GamerPower.com` });
			return interaction.editReply({ embeds: [embed] });
		} catch (error) {
			console.error("Free games error:", error.message);
			return interaction.editReply("Something went wrong while checking for free games. Try again in a bit.");
		}
	},
};
