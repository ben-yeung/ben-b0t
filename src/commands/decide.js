const Discord = require("discord.js");
const { SlashCommandBuilder } = require("@discordjs/builders");
const colors = require("../colors.json");

module.exports = {
  createdAt: "2022-12-02",
  updatedAt: "2026-12-30",
  data: new SlashCommandBuilder()
    .setName("decide")
    .setDescription("Let ben b0t decide for you!")
    .addStringOption((option) =>
      option.setName("choices").setDescription("Separate choices with 'or' or commas, e.g. pizza, tacos or sushi").setRequired(true)
    ),
  options: "[choices]",
  async execute(interaction, args, client) {
    const choices = interaction.options
      .getString("choices")
      .split(/,|(?:^|\s+)or(?=\s|$)/i)
      .map((choice) => choice.trim())
      .filter(Boolean);

    if (choices.length > 1) {
      const choice = choices[Math.floor(Math.random() * choices.length)];

      let phrases = [
        "I asked my mom and she said you should",
        "My gut feeling says",
        "Local expert recommended you should",
        "Siri said",
        "If I were you I would",
        "This is a good choice:",
        "I would definitely choose",
        "Survey says:",
        "My gut says you should",
        "The obvious choice is",
        "If I were you I would",
      ];
      let phraseChoice = phrases[Math.floor(Math.random() * phrases.length)];
      return interaction.reply({ content: `${phraseChoice} **${choice}**`, allowedMentions: { parse: [] } });
    } else {
      return interaction.reply({
        content: "You must enter at least two choices separated by 'or' or commas EX: /decide do homework or play basketball",
        flags: Discord.MessageFlags.Ephemeral,
      });
    }
  },
};
