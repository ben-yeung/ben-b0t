const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require("discord.js");
const colors = require("../colors.json");
const { searchGames, getGame } = require("../utils/deals");
const { startButtonSession } = require("../utils/buttonSession");
const { alternativesButton, buildAlternatives } = require("../utils/alternatives");

const MAX_GAMES = 6; // the game shown plus up to five alternatives
const MAX_OFFERS = 6;

const money = (price) => (price === 0 ? "Free" : `$${price.toFixed(2)}`);
const discount = ({ savings }) => (savings > 0 ? ` (-${savings}%)` : "");

// CheapShark blocks the bot for up to an hour after too many requests
const errorMessage = (error, fallback) => (error.message.includes("HTTP 429") ? "I've looked up too many prices lately. Try again in an hour or so." : fallback);

const BIG_DISCOUNT = 40; // percent off that raises the rating by one color

const RATINGS = {
	good: { emoji: "🟢", color: colors.green_dark },
	okay: { emoji: "🟡", color: colors.yellow },
	bad: { emoji: "🔴", color: colors.red_light },
};

// Rates the best price by how far it is above the all-time low. The older that low is, the
// more leeway the price gets: each year adds 50%, up to five years. So 15% above a brand new
// low is still good, and so is about 50% above one from five years ago.
// A big discount then moves the rating up one color, and a low from five or more years ago is
// too old to be worth waiting for, so those are never red.
function ratePrice({ price, savings }, lowest) {
	if (price === 0) return { ...RATINGS.good, text: "It's free right now" };
	const isBigDiscount = savings >= BIG_DISCOUNT;
	if (!lowest) return savings > 0 ? { ...(isBigDiscount ? RATINGS.good : RATINGS.okay), text: "On sale, but there's no price history to compare" } : { ...RATINGS.bad, text: "Not on sale right now" };
	if (price <= lowest.price) return savings > 0 ? { ...RATINGS.good, text: "This is its lowest price ever" } : { ...RATINGS.okay, text: "Not on sale, but it's never been cheaper" };

	const low = `${lowest.price === 0 ? "it was **free**" : `lowest was **${money(lowest.price)}**`} <t:${lowest.date}:R>`;
	const years = Math.min(Math.max((Date.now() / 1000 - lowest.date) / (365 * 24 * 60 * 60), 0), 5);
	const gap = (price / lowest.price - 1) / (1 + years * 0.5); // Infinity if it was once given away
	const isClose = gap <= 0.15 || price - lowest.price <= 1;
	const isDecent = isClose || gap <= 0.5;
	if ((savings > 0 && isClose) || (isBigDiscount && isDecent)) return { ...RATINGS.good, text: `Good price, ${low}` };
	if (isDecent || isBigDiscount) return { ...RATINGS.okay, text: `Decent price, ${low}` };
	if (years >= 5) return { ...RATINGS.okay, text: `Not its best price, but ${low}` };
	return { ...RATINGS.bad, text: `Worth waiting, ${low}` };
}

function buildButtons({ offers, steamAppID }, hasAlternatives) {
	const [best] = offers;
	const buttons = [];
	if (best.url) buttons.push(new ButtonBuilder().setLabel(best.store).setURL(best.url).setStyle(ButtonStyle.Link));
	if (steamAppID && best.store !== "Steam") buttons.push(new ButtonBuilder().setLabel("Steam").setURL(`https://store.steampowered.com/app/${steamAppID}`).setStyle(ButtonStyle.Link));
	if (hasAlternatives) buttons.push(alternativesButton());
	return buttons.length ? [new ActionRowBuilder().addComponents(buttons)] : [];
}

// Best price and its rating up top, then details about the game, then other stores
function buildDeal(game, hasAlternatives) {
	const { title, thumbnail, steamAppID, offers, lowest, steamRating, metacritic, releaseDate } = game;
	const [best] = offers;
	const summary = [`## ${money(best.price)}${best.savings > 0 ? ` ~~${money(best.retail)}~~` : ""}${discount(best)}`, `on **${best.store}**`];
	const rating = ratePrice(best, lowest);
	summary.push("", `${rating.emoji} ${rating.text}`);

	const embed = new EmbedBuilder()
		.setTitle(title.slice(0, 256))
		.setURL(steamAppID ? `https://store.steampowered.com/app/${steamAppID}` : best.url)
		.setColor(rating.color)
		.setDescription(summary.join("\n"))
		.setFooter({ text: "Prices in USD from CheapShark" });
	if (thumbnail) embed.setThumbnail(thumbnail);

	if (steamRating) embed.addFields([{ name: "Steam Reviews", value: `${steamRating.text}\n-# ${steamRating.percent}% of ${steamRating.count.toLocaleString("en-US")}`, inline: true }]);
	if (metacritic) embed.addFields([{ name: "Metacritic", value: `${metacritic} / 100`, inline: true }]);
	if (releaseDate) embed.addFields([{ name: "Released", value: `<t:${releaseDate}:D>`, inline: true }]);
	const others = offers.slice(1).sort((a, b) => (b.store === "Steam") - (a.store === "Steam")); // Steam first, then by price
	if (others.length) {
		const lines = others.slice(0, MAX_OFFERS - 1).map((offer) => `**${money(offer.price)}**${discount(offer)} · ${offer.url ? `[${offer.store}](${offer.url})` : offer.store}`);
		while (lines.join("\n").length > 1000) lines.pop(); // embed fields cap at 1024 characters and links are long
		const hidden = others.length - lines.length;
		if (hidden > 0) lines.push(`-# and ${hidden} more`);
		embed.addFields([{ name: "Other Stores", value: lines.join("\n") }]);
	}

	return { embeds: [embed], components: buildButtons(game, hasAlternatives) };
}

module.exports = {
	createdAt: "2026-12-23",
	updatedAt: "2026-12-30",
	data: new SlashCommandBuilder()
		.setName("deals")
		.setDescription("Find the cheapest price for a PC game.")
		.addStringOption((option) => option.setName("game").setDescription("Which game are you looking for?").setRequired(true).setMaxLength(100)),
	options: "[game]",
	async execute(interaction, args, client) {
		const query = interaction.options.getString("game");
		await interaction.deferReply();

		let name, found, games, current, index;
		try {
			({ name, found, games } = await searchGames(query, MAX_GAMES));
			if (found) [current, index] = [await getGame(games[0].id), 0];
		} catch (error) {
			console.error("Deal error:", error.message);
			return interaction.editReply(errorMessage(error, "Something went wrong while checking prices. Try again in a bit."));
		}
		if (!games.length || (found && !current.offers.length)) {
			return interaction.editReply({ content: `I couldn't find any PC store prices for **${query}**.`, allowedMentions: { parse: [] } });
		}

		// With no real match there's no game to show yet, only similar ones to pick from
		const showAlternatives = () => (current ? buildAlternatives(games, index) : buildAlternatives(games, undefined, `Couldn't find PC prices for "${name}". Did you mean one of these?`));
		const message = await interaction.editReply(found ? buildDeal(current, games.length > 1) : showAlternatives());
		if (found && games.length === 1) return;

		const onClick = async (btn) => {
			if (btn.customId === "alt_show") return btn.update(showAlternatives());
			if (btn.customId === "alt_back") return btn.update(buildDeal(current, true));
			await btn.deferUpdate();
			try {
				const picked = Number(btn.customId.split("_")[1]);
				const game = await getGame(games[picked].id);
				if (!game.offers.length) throw new Error("no current offers");
				[current, index] = [game, picked];
				await interaction.editReply(buildDeal(current, true));
			} catch (error) {
				console.error("Deal error:", error.message);
				await btn.followUp({ content: errorMessage(error, "Couldn't load that game. Try again in a bit."), flags: MessageFlags.Ephemeral });
			}
		};
		startButtonSession(interaction, message, onClick, () => (current ? buildDeal(current, false) : { components: [] })); // store links keep working after the buttons expire
	},
};
