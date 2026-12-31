const { SlashCommandBuilder, MessageFlags } = require("discord.js");
const { rollDice, flipCoin } = require("../utils/dice");
const { emoji } = require("../utils/emojis");

const COIN = /^(?:flip )?(?:a )?coin(?: ?flip)?$|^flip$/i;

module.exports = {
	createdAt: "2026-12-30",
	data: new SlashCommandBuilder()
		.setName("roll")
		.setDescription("Roll dice or flip a coin.")
		.addStringOption((option) => option.setName("dice").setDescription("e.g. d20, 2d6+3 or coin. Rolls one six-sided die if left empty.").setRequired(false).setMaxLength(50)),
	options: "(dice)",
	async execute(interaction, args, client) {
		const dice = interaction.options.getString("dice")?.trim() || "d6";
		if (COIN.test(dice)) return interaction.reply(`${emoji("coin")} **${flipCoin()}**`);

		const { total, parts, error } = rollDice(dice);
		if (error) return interaction.reply({ content: error, flags: MessageFlags.Ephemeral });

		// A single die's roll is already the total
		const isSingle = parts.length === 1 && parts[0].endsWith(`: ${total}`);
		const details = isSingle ? "" : `\n-# ${parts.join(" | ")}`;
		return interaction.reply(`${emoji("dice")} ${dice.toLowerCase()} → **${total.toLocaleString("en-US")}**${details}`);
	},
};
