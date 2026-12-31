const Discord = require("discord.js");
const { SlashCommandBuilder } = require("@discordjs/builders");
const colors = require("../colors.json");

module.exports = {
  createdAt: "2022-12-03",
  updatedAt: "2026-12-30",
  data: new SlashCommandBuilder()
    .setName("say")
    .setDescription("Makes the bot speak in a certain channel.")
    .setDefaultMemberPermissions(Discord.PermissionFlagsBits.ManageChannels)
    .setContexts(Discord.InteractionContextType.Guild)
    .addChannelOption((option) => option.setName("channel").setDescription("Channel to send the message to.").setRequired(true))
    .addStringOption((option) => option.setName("message").setDescription("Message to send.").setRequired(true)),
  options: "[channel] [message]",
  async execute(interaction, args, client) {
    if (!interaction.channel.permissionsFor(interaction.member).has(Discord.PermissionFlagsBits.ManageChannels))
      return interaction.reply({ content: "Sorry, you don't have access to that command.", flags: Discord.MessageFlags.Ephemeral });

    let argsresult = interaction.options.getString("message");
    let mChannel = interaction.options.getChannel("channel");

    // Only people who could ping @everyone themselves can do it through the bot
    const canPingAll = mChannel.permissionsFor(interaction.member).has(Discord.PermissionFlagsBits.MentionEveryone);
    const allowedMentions = { parse: canPingAll ? ["users", "roles", "everyone"] : ["users"] };

    try {
      await mChannel.send({ content: argsresult, allowedMentions });
    } catch (error) {
      console.error("Say error:", error.message);
      return interaction.reply({ content: `I couldn't send a message in ${mChannel}. Check that it's a text channel I can post in.`, flags: Discord.MessageFlags.Ephemeral });
    }
    return interaction.reply({ content: `Sent in ${mChannel}.`, flags: Discord.MessageFlags.Ephemeral });
  },
};
