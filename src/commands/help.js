const Discord = require("discord.js");
const { SlashCommandBuilder } = require("@discordjs/builders");
const config = require("../config");
const { ButtonBuilder, ActionRowBuilder } = require("discord.js");
const { startButtonSession } = require("../utils/buttonSession");

// Commands are tagged for three months after the createdAt or updatedAt date in their file ("YYYY-MM-DD")
const TAG_MS = 90 * 24 * 60 * 60 * 1000;
const isRecent = (date) => Boolean(date) && Date.now() - new Date(date) < TAG_MS;
const getTag = ({ createdAt, updatedAt }) => (isRecent(createdAt) ? " `🆕 New`" : isRecent(updatedAt) ? " `✨ Updated`" : "");

module.exports = {
  createdAt: "2022-12-02",
  updatedAt: "2026-12-30",
  data: new SlashCommandBuilder().setName("help").setDescription("Get the list of current commands."),
  options: "",
  async execute(interaction, args, client) {
    let helpDesc = `These are the current commands available for use!`;

    exclusions = ["help", "modclear", "say", "checkevents"];

    var pages = {};
    var c = 0;
    pages[c] = [];
    var charCount = 0; //each embed can only have 1024 chars max
    client.commands.forEach((value, key) => {
      if (exclusions.includes(key)) return;

      // Skip context-menu / non-slash commands: they have no text description to list.
      const description = value.data && value.data.description;
      if (!description) return;
      const options = value.options || "";

      if (charCount > 400) {
        c += 1;
        pages[c] = [];
        charCount = 0;
      }

      const tag = getTag(value);
      pages[c].push(`**/${key}** ${options}${tag} \n ${description}`);
      charCount += key.length + options.length + tag.length + description.length + 10;
    });

    var embeds = [];
    for (var i = 0; i < Object.keys(pages).length; i++) {
      let embed = new Discord.EmbedBuilder()
        .setColor(config.COLOR_SCHEME)
        .setTitle(`Active Commands | Page ${i + 1}`)
        .setDescription(pages[i].join("\n\n"))
        .setFooter({
          text: "Created with ❤️",
        });

      embeds.push(embed);
    }

    let page = 0;
    const buildPage = () => {
      const prevBtn = new ButtonBuilder().setLabel("Prev").setCustomId("help_prev").setStyle("Primary").setDisabled(page === 0);
      const nextBtn = new ButtonBuilder().setLabel("Next").setCustomId("help_next").setStyle("Primary").setDisabled(page === embeds.length - 1);
      return { embeds: [embeds[page]], components: [new ActionRowBuilder().addComponents(prevBtn, nextBtn)] };
    };

    await interaction.reply({ ...buildPage(), flags: Discord.MessageFlags.Ephemeral });
    const message = await interaction.fetchReply();
    startButtonSession(interaction, message, (btn) => {
      page += btn.customId === "help_next" ? 1 : -1;
      page = Math.min(Math.max(page, 0), embeds.length - 1);
      return btn.update(buildPage());
    });
  },
};
