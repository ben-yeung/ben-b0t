const Discord = require("discord.js");
const { SlashCommandBuilder } = require("@discordjs/builders");
const colors = require("../colors.json");
const { calculate, TIMEOUT_MS } = require("../utils/calculate");

module.exports = {
  createdAt: "2022-12-02",
  updatedAt: "2026-12-30",
  data: new SlashCommandBuilder()
    .setName("calc")
    .setDescription("Compute a given equation.")
    .addStringOption((option) => option.setName("expression").setDescription("ie '1 + 1'").setRequired(true)),
  options: "[expression]",
  async execute(interaction, args, client) {
    const expr = interaction.options.getString("expression");
    await interaction.deferReply(); // shows "thinking..." and gives us 15 minutes to edit in the answer instead of 3 seconds
    try {
      const resp = await calculate(expr);

      const embed = new Discord.EmbedBuilder()
        .setColor(colors.blue_light)
        .setTitle("According to my calculations...")
        .addFields([
          { name: "**Input**", value: `\`\`\`\n${expr}\`\`\`` },
          { name: "**Output**", value: `\`\`\`\n${resp}\`\`\`` },
        ]);

      return await interaction.editReply({ embeds: [embed] });
    } catch (e) {
      if (e.timedOut) return interaction.editReply(`That took longer than ${TIMEOUT_MS / 1000} seconds, so I stopped it. Try something smaller, or check for a function that never ends.`);
      return interaction.editReply("Sorry I couldn't compute that. It may not be a valid calculation, or it was too big.");
    }
  },
};
