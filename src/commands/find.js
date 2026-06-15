const Discord = require("discord.js");
const { SlashCommandBuilder } = require("@discordjs/builders");
const { ButtonBuilder, ActionRowBuilder } = require("discord.js");
const config = require("../config");
const colors = require("../colors.json");
const axios = require("axios");
const { QuickDB } = require("quick.db");
const db = new QuickDB();
const ms = require("ms");

const DDG_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

function ddgCookies(res) {
	const sc = res.headers["set-cookie"];
	return sc ? sc.map((c) => c.split(";")[0]).join("; ") : "";
}

// DuckDuckGo image search is unofficial and key-less: fetch a per-query "vqd"
// token from the HTML page, then call the i.js endpoint with that token.
// Returns an array of { url, source }. Relies on an undocumented endpoint, so
// it may need updating if DuckDuckGo changes it.
async function ddgImageSearch(query) {
	const tokenRes = await axios.get("https://duckduckgo.com/", {
		params: { q: query, ia: "images", iax: "images" },
		headers: { "User-Agent": DDG_UA, "Accept-Language": "en-US,en;q=0.9" },
	});
	const match = tokenRes.data.match(/vqd=["']([^"']+)["']/) || tokenRes.data.match(/vqd=([0-9-]+)/);
	if (!match) throw new Error("Could not extract DuckDuckGo vqd token");

	const res = await axios.get("https://duckduckgo.com/i.js", {
		params: { l: "us-en", o: "json", q: query, vqd: match[1], f: ",,,", p: "1" }, // p=1 enables SafeSearch; use "-1" to disable
		headers: {
			"User-Agent": DDG_UA,
			Accept: "application/json, text/javascript, */*; q=0.01",
			"Accept-Language": "en-US,en;q=0.9",
			Referer: "https://duckduckgo.com/",
			"X-Requested-With": "XMLHttpRequest",
			"sec-fetch-dest": "empty",
			"sec-fetch-mode": "cors",
			"sec-fetch-site": "same-origin",
			...(ddgCookies(tokenRes) ? { Cookie: ddgCookies(tokenRes) } : {}),
		},
	});
	return (res.data.results || []).filter((r) => r.image).map((r) => ({ url: r.image, source: r.url || r.image }));
}

async function pruneQueries(author) {
	let queries = await db.get(`${author.id}.findquery`);
	if (!queries) return;

	for (const [key, val] of Object.entries(queries)) {
		if (Date.now() - val[2] >= 120000) {
			delete queries[key];
			console.log("PRUNED A QUERY");
		}
	}
	await db.set(`${author.id}.findquery`, queries);
}

module.exports = {
	data: new SlashCommandBuilder()
		.setName("find")
		.setDescription("Search the web for images via DuckDuckGo.")
		.addStringOption((option) => option.setName("query").setDescription("What would you like to see today?").setRequired(true)),
	options: "[query]",
	async execute(interaction, args, client) {
		const author = interaction.user;

		const findStarted = await db.get(`${author.id}.findstarted`);
		if (findStarted && Date.now() - findStarted <= 10000) {
			return interaction.reply({
				content: `Please close your most recent find command or wait ${ms(10000 - (Date.now() - findStarted))} before starting another query!`,
				flags: Discord.MessageFlags.Ephemeral,
			});
		} else {
			await db.set(`${author.id}.findstarted`, Date.now());
			await pruneQueries(author);
		}

		let search = interaction.options.getString("query");

		const intros = ["Searching the web for", "Scouring the web for", "Researching scholarly articles for", "Surfing the web for", "Checking a picture book for", "Feeling lucky? Looking for", "Hey Alexa, what is a", "Hey Siri, what is a", "Asking a professor for"];
		let choice = intros[Math.floor(Math.random() * intros.length)];
		await interaction.reply({ content: `${choice} \`${search}\` ${config.LOADING_EMOJI}` });

		// Fetch images via DuckDuckGo (unofficial, key-less image search)
		let img_res = [];
		try {
			img_res = await ddgImageSearch(search);
		} catch (error) {
			console.error("Find (DuckDuckGo) error:", error.response ? error.response.status : error.message);
			await db.delete(`${author.id}.findstarted`);
			return interaction.editReply({ content: "Something went wrong while fetching images." });
		}

		console.log(`Found ${img_res.length} results for /find query.`);
		// console.log("\n----------------------------------------")
		if (!img_res.length) {
			await db.delete(`${author.id}.findstarted`);
			return interaction.editReply({ content: "No images found with these keywords. It might be NSFW 😳" });
		}

		let currInd = 0;
		let chosenOne = img_res[currInd].url;
		let chosenOneSRC = img_res[currInd].source;

		let embed = new Discord.EmbedBuilder()
			.setTitle(`Results for '${search}' | Page ${currInd + 1}`)
			.setDescription(`Asker: <@${author.id}> \n`)
			.setColor(config.COLOR_SCHEME)
			.setImage(chosenOne)
			.setTimestamp();

		const nextBtn = new ButtonBuilder().setLabel("Next").setCustomId("find_next").setStyle("Primary");

		const prevBtn = new ButtonBuilder().setLabel("Prev").setCustomId("find_prev").setStyle("Primary");

		const closeBtn = new ButtonBuilder().setLabel("Close").setCustomId("find_close").setStyle("Danger");

		const sourceBtn = new ButtonBuilder().setLabel("Source").setURL(chosenOneSRC).setStyle("Link");

		prevBtn.setDisabled(true);
		const row = img_res.length > 1 ? new ActionRowBuilder().addComponents(prevBtn, nextBtn, sourceBtn, closeBtn) : new ActionRowBuilder().addComponents(sourceBtn, closeBtn);

		await interaction.editReply({ content: " ­", embeds: [embed], components: [row] });
		const message = await interaction.fetchReply();

		if (img_res.length == 1) return;

		let currQueries = (await db.get(`${author.id}.findquery`)) ?? {};
		currQueries[message.id] = [img_res, currInd, Date.now()];
		await db.set(`${author.id}.findquery`, currQueries);

		//   console.log(db.get(`${author.id}.findquery`));

		const filter = (btn) => {
			return btn.user.id === interaction.user.id && btn.message.id == message.id;
		};

		const collector = interaction.channel.createMessageComponentCollector({
			filter,
			time: 120000,
		});

		collector.on("collect", async (btn) => {
			try {
				const id = btn.customId;

				let queries = await db.get(`${author.id}.findquery`);
				const stored = queries?.[btn.message.id];
				if (!stored) {
					await btn.reply({ content: "Session expired or not found. Try using /find again.", flags: Discord.MessageFlags.Ephemeral }).catch(() => {});
					return;
				}
				let img_res = stored[0];
				var currInd = stored[1];

				if (id === "find_next") {
					prevBtn.setDisabled(false);
					currInd++;
					queries[btn.message.id][1] = currInd;
					await db.set(`${author.id}.findquery`, queries);
					let chosenOne = img_res[currInd].url;
					let chosenOneSRC = img_res[currInd].source;
					let embed = new Discord.EmbedBuilder()
						.setTitle(`Results for '${search}' | Page ${currInd + 1}`)
						.setDescription(`Asker: <@${author.id}> \n`)
						.setColor(config.COLOR_SCHEME)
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
					await db.set(`${author.id}.findquery`, queries);
					let chosenOne = img_res[currInd].url;
					let chosenOneSRC = img_res[currInd].source;
					let embed = new Discord.EmbedBuilder()
						.setTitle(`Results for '${search}' | Page ${currInd + 1}`)
						.setDescription(`Asker: <@${author.id}> \n`)
						.setColor(config.COLOR_SCHEME)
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
					await interaction.deleteReply();
					await db.delete(`${author.id}.findstarted`);
					delete queries[btn.message.id];
					await db.set(`${author.id}.findquery`, queries);
					return;
				}

				btn.deferUpdate();
			} catch (err) {
				console.error("Find button handler error:", err);
				await btn.reply({ content: "Something went wrong. Try /find again.", flags: Discord.MessageFlags.Ephemeral }).catch(() => {});
			}
		});
	},
};
