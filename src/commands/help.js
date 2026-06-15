const Discord = require("discord.js");
const { SlashCommandBuilder } = require("@discordjs/builders");
const config = require("../config");
const { ButtonBuilder, ActionRowBuilder } = require("discord.js");

module.exports = {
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

      pages[c].push(`**/${key}** ${options} \n ${description}`);
      charCount += key.length + options.length + description.length + 10;
    });

    var embeds = [];
    for (var i = 0; i < Object.keys(pages).length; i++) {
      let embed = new Discord.EmbedBuilder()
        .setColor(config.COLOR_SCHEME)
        .setTitle(`Active Commands | Page ${i + 1}`)
        .setDescription(pages[i].join("\n\n"))
        .setFooter({
          text: "Created with ❤️ by ben.#0673",
        });

      embeds.push(embed);
    }

    const nextBtn = new ButtonBuilder().setLabel("Next").setCustomId("help_next").setStyle("Primary");
    const prevBtn = new ButtonBuilder().setLabel("Prev").setCustomId("help_prev").setStyle("Primary");
    prevBtn.setDisabled(true);

    const row = new ActionRowBuilder().addComponents(prevBtn, nextBtn);

    var currInd = 0;
    const author = interaction.user;
    await interaction.reply({ embeds: [embeds[0]], components: [row], flags: Discord.MessageFlags.Ephemeral });

    if (currInd >= embeds.length) return;

    const filter = (btn) => {
      return author.id === btn.user.id;
    };

    const collector = interaction.channel.createMessageComponentCollector({
      filter,
      time: 90000,
    });

    collector.on("collect", async (btn) => {
      //console.log(btn.customId)
      const id = btn.customId;
      if (id === "help_next") {
        prevBtn.setDisabled(false);
        currInd++;
        let embed = embeds[currInd];

        if (currInd + 1 == embeds.length) {
          nextBtn.setDisabled(true);
        } else {
          nextBtn.setDisabled(false);
        }
        const row = new ActionRowBuilder().addComponents(prevBtn, nextBtn);
        await interaction.editReply({
          components: [row],
          embeds: [embed],
        });
      } else if (id === "help_prev") {
        nextBtn.setDisabled(false);
        currInd--;
        let embed = embeds[currInd];

        if (currInd === 0) {
          prevBtn.setDisabled(true);
        }
        const row = new ActionRowBuilder().addComponents(prevBtn, nextBtn);
        await interaction.editReply({
          components: [row],
          embeds: [embed],
        });
      }

      btn.deferUpdate();
    });
  },
};
