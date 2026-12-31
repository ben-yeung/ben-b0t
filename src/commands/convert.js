const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require("discord.js");
const colors = require("../colors.json");
const { convert } = require("../utils/convert");

const DEGREES = { f: "°F", "°f": "°F", fahrenheit: "°F", degf: "°F", c: "°C", "°c": "°C", celsius: "°C", degc: "°C" };

const ISO_CURRENCIES = new Set(Intl.supportedValuesOf("currency"));

// e.g. "$100.00 USD" or "¥16,182 JPY". The code stays because many currencies share a symbol.
function formatMoney(value, code) {
	if (!ISO_CURRENCIES.has(code)) return `${value.toLocaleString("en-US", Math.abs(value) < 1 ? { maximumSignificantDigits: 6 } : { maximumFractionDigits: 6 })} ${code}`; // mostly crypto
	const options = { style: "currency", currency: code, currencyDisplay: "narrowSymbol" };
	const size = Math.abs(value);
	if (size !== 0 && size < 1) options.maximumSignificantDigits = 3; // don't round tiny amounts to zero
	const text = value.toLocaleString("en-US", options);
	return text.includes(code) ? text : `${text} ${code}`; // currencies without a symbol already show their code
}

// e.g. "8.05 km" or "37.78°C"
function formatUnit(value, unit) {
	const size = Math.abs(value);
	const extreme = size !== 0 && (size < 0.0001 || size >= 1e15);
	const number = extreme ? value.toExponential(4) : value.toLocaleString("en-US", { maximumFractionDigits: size >= 1 ? 2 : 6 });
	const degrees = DEGREES[unit.toLowerCase()];
	return degrees ? `${number}${degrees}` : `${number} ${unit}`;
}

module.exports = {
	createdAt: "2026-12-23",
	updatedAt: "2026-12-30",
	data: new SlashCommandBuilder()
		.setName("convert")
		.setDescription("Convert between currencies, crypto or units.")
		.addNumberOption((option) => option.setName("amount").setDescription("How much? e.g. 100").setRequired(true))
		.addStringOption((option) => option.setName("from").setDescription("e.g. USD, $, BTC, canadian dollars, miles, F, mpg").setRequired(true).setMaxLength(30))
		.addStringOption((option) => option.setName("to").setDescription("e.g. EUR, ¥, ETH, km, C, ml, l/100km").setRequired(true).setMaxLength(30)),
	options: "[amount] [from] [to]",
	async execute(interaction, args, client) {
		const { options } = interaction;
		const amount = options.getNumber("amount");

		let result;
		try {
			result = await convert(amount, options.getString("from"), options.getString("to"));
		} catch (error) {
			console.error("Convert error:", error.message);
			result = { error: "I couldn't get exchange rates just now. Try again in a bit." };
		}
		if (result.error) {
			return interaction.reply({ content: result.error, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
		}

		const { type, value, from, to } = result;
		const format = type === "unit" ? formatUnit : formatMoney;
		const embed = new EmbedBuilder().setColor(colors.blue_light).setTitle(`${format(amount, from)} = ${format(value, to)}`);
		if (type === "currency") embed.setDescription("-# [Rates By Exchange Rate API](https://www.exchangerate-api.com), updated daily");
		if (type === "crypto") embed.setDescription("-# Crypto rates from Coinbase, other currencies from [Exchange Rate API](https://www.exchangerate-api.com)");
		return interaction.reply({ embeds: [embed] });
	},
};
