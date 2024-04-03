const Discord = require("discord.js");
const { SlashCommandBuilder } = require("@discordjs/builders");
const { ButtonBuilder, ActionRowBuilder } = require("discord.js");
const botconfig = require("../botconfig.json");
const colors = require("../colors.json");
const webdriver = require("selenium-webdriver");
const chrome = require("selenium-webdriver/chrome");
const { By } = webdriver;
const db = require("quick.db");
const ms = require("ms");
const url = require("url");

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function pruneQueries(author) {
  let queries = db.get(`${author.id}.findquery`);
  if (!queries) return;

  for (const [key, val] of Object.entries(queries)) {
    if (Date.now() - val[2] >= 120000) {
      delete queries[key];
      console.log("PRUNED A QUERY");
    }
  }
  db.set(`${author.id}.findquery`, queries);
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("find")
    .setDescription("Search Google Images for a given query.")
    .addStringOption((option) => option.setName("query").setDescription("What would you like to see today?").setRequired(true)),
  options: "[query]",
  async execute(interaction, args, client) {
    const author = interaction.user;

    if (db.get(`${author.id}.findstarted`) && Date.now() - db.get(`${author.id}.findstarted`) <= 10000) {
      return interaction.reply({
        content: `Please close your most recent find command or wait ${ms(10000 - (Date.now() - db.get(`${author.id}.findstarted`)))} before starting another query!`,
        ephemeral: true,
      });
    } else {
      db.set(`${author.id}.findstarted`, Date.now());
      pruneQueries(author);
    }

    let search = interaction.options.getString("query");

    const intros = ["Searching the web for", "Scouring the web for", "Researching scholarly articles for", "Surfing the web for", "Checking a picture book for", "Feeling lucky? Looking for", "Hey Alexa, what is a", "Hey Siri, what is a", "Asking a professor for"];
    let choice = intros[Math.floor(Math.random() * intros.length)];
    await interaction.reply({ content: `${choice} \`${search}\` <a:working:821570743329882172>`, ephemeral: true });

    // Selenium stuff to fetch images from google images
    try {
      let classTarget = "YQ4gaf"; // This is for Google Images img element class
      let options = new chrome.Options();
      options.addArguments("--no-sandbox");
      options.addArguments("--headless");
      options.addArguments("window-size=1920,1080");
      options.addArguments("--disable-gpu");
      options.addArguments("--disable-crash-reporter");
      options.addArguments("--disable-extensions");
      options.addArguments("--disable-in-process-stack-traces");
      options.addArguments("--disable-logging");
      options.addArguments("--disable-dev-shm-usage");
      options.addArguments("--log-level=3");
      options.addArguments("--output=/dev/null");

      const driver = new webdriver.Builder().forBrowser(webdriver.Browser.CHROME).setChromeOptions(options).build();

      await driver.get(`https://www.google.com/search?q=${search.split(" ").join("+")}&sclient=img&udm=2`);
      await delay(2000);
      var img_res = [];
      var notFound = false;
      for (var i = 1; i < 11; i++) {
        let elemContainer = await driver.findElement(By.xpath(`//*[@id="rso"]/div/div/div[1]/div/div/div[${i}]/div[2]/h3`));
        if (elemContainer === null) {
          if (notFound) {
            break;
          }
          notFound = true;
        }
        await elemContainer.click();
        let elem = await elemContainer.findElement(By.css("a"));
        let elemHREF = await elem.getAttribute("href");
        if (elemHREF) {
          const parsedLink = url.parse(elemHREF, { parseQueryString: true });
          const imageurl = parsedLink.query.imgurl;
          const source = parsedLink.query.imgrefurl;
          img_res.push({ url: imageurl, source: source });
        }
      }
      await driver.close();
    } catch (error) {
      console.log(error);
      return interaction.editReply({ content: "Something went wrong while fetching images." });
    }

    console.log(`Found ${img_res.length} results for /find query.`);
    // console.log("\n----------------------------------------")
    if (!img_res.length) {
      db.delete(`${author.id}.findstarted`);
      return interaction.editReply({ content: "No images found with these keywords. It might be NSFW 😳" });
    }

    let currInd = 0;
    let chosenOne = img_res[currInd].url;
    let chosenOneSRC = img_res[currInd].source;

    let embed = new Discord.EmbedBuilder()
      .setTitle(`Results for '${search}' | Page ${currInd + 1}`)
      .setDescription(`Asker: <@${author.id}> \n`)
      .setColor(botconfig.COLOR_SCHEME)
      .setImage(chosenOne)
      .setTimestamp();

    const nextBtn = new ButtonBuilder().setLabel("Next").setCustomId("find_next").setStyle("Primary");

    const prevBtn = new ButtonBuilder().setLabel("Prev").setCustomId("find_prev").setStyle("Primary");

    const closeBtn = new ButtonBuilder().setLabel("Close").setCustomId("find_close").setStyle("Danger");

    const sourceBtn = new ButtonBuilder().setLabel("Source").setURL(chosenOneSRC).setStyle("Link");

    prevBtn.setDisabled(true);
    const row = img_res.length > 1 ? new ActionRowBuilder().addComponents(prevBtn, nextBtn, sourceBtn, closeBtn) : new ActionRowBuilder().addComponents(sourceBtn, closeBtn);

    await interaction.editReply({ content: " ­", embeds: [embed], components: [row], ephemeral: false });
    const message = await interaction.fetchReply();

    if (img_res.length == 1) return;

    if (!db.get(`${author.id}.findquery`)) {
      let currQueries = {};
      currQueries[message.id] = [img_res, currInd, Date.now()];
      db.set(`${author.id}.findquery`, currQueries);
    } else {
      let currQueries = db.get(`${author.id}.findquery`);
      currQueries[message.id] = [img_res, currInd, Date.now()];
      db.set(`${author.id}.findquery`, currQueries);
    }

    //   console.log(db.get(`${author.id}.findquery`));

    const filter = (btn) => {
      return btn.user.id === interaction.user.id && btn.message.id == message.id;
    };

    const collector = interaction.channel.createMessageComponentCollector({
      filter,
      time: 120000,
    });

    collector.on("collect", async (btn) => {
      const id = btn.customId;

      let queries = db.get(`${author.id}.findquery`);
      //   console.log(queries);
      let img_res = queries[btn.message.id][0];
      var currInd = queries[btn.message.id][1];

      if (id === "find_next") {
        prevBtn.setDisabled(false);
        currInd++;
        queries[btn.message.id][1] = currInd;
        db.set(`${author.id}.findquery`, queries);
        let chosenOne = img_res[currInd].url;
        let chosenOneSRC = img_res[currInd].source;
        let embed = new Discord.EmbedBuilder()
          .setTitle(`Results for '${search}' | Page ${currInd + 1}`)
          .setDescription(`Asker: <@${author.id}> \n`)
          .setColor(botconfig.COLOR_SCHEME)
          .setImage(chosenOne)
          .setTimestamp();

        if (currInd >= img_res.length - 1) {
          nextBtn.setDisabled(true);
        } else {
          nextBtn.setDisabled(false);
        }

        sourceBtn.setURL(chosenOneSRC);
        const row = new ActionRowBuilder().addComponents(prevBtn, nextBtn, sourceBtn, closeBtn);
        await interaction.editReply({
          components: [row],
          embeds: [embed],
        });
      } else if (id === "find_prev") {
        nextBtn.setDisabled(false);
        currInd--;
        queries[btn.message.id][1] = currInd;
        db.set(`${author.id}.findquery`, queries);
        let chosenOne = img_res[currInd].url;
        let chosenOneSRC = img_res[currInd].source;
        let embed = new Discord.EmbedBuilder()
          .setTitle(`Results for '${search}' | Page ${currInd + 1}`)
          .setDescription(`Asker: <@${author.id}> \n`)
          .setColor(botconfig.COLOR_SCHEME)
          .setImage(chosenOne)
          .setTimestamp();

        if (currInd === 0) {
          prevBtn.setDisabled(true);
        }

        sourceBtn.setURL(chosenOneSRC);
        const row = new ActionRowBuilder().addComponents(prevBtn, nextBtn, sourceBtn, closeBtn);
        await interaction.editReply({
          components: [row],
          embeds: [embed],
        });
      } else if (id === "find_close") {
        interaction.deleteReply();
        db.delete(`${author.id}.findstarted`);
        delete queries[btn.message.id];
        db.set(`${author.id}.findquery`, queries);
        return;
      }

      btn.deferUpdate();
    });
  },
};
