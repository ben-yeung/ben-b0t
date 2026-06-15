const Discord = require("discord.js");
const { SlashCommandBuilder } = require("@discordjs/builders");
const colors = require("../colors.json");
const weather = require("weather-js");
const { QuickDB } = require("quick.db");
const db = new QuickDB();
const { ButtonBuilder, ActionRowBuilder } = require("discord.js");

function tConvert(time) {
	// Check correct time format and split into components
	time = time.match(/^([01]\d|2[0-3])(:)([0-5]\d)(:[0-5]\d)?$/) || [time];

	if (time.length > 1) {
		// If time format correct
		time = time.slice(1); // Remove full string match value
		time[0] = +time[0] % 12 || 12; // Adjust hours
		time.splice(time.length - 1); // Delete seconds
	}
	return time.join(""); // return adjusted time or original string
}

function dConvert(date) {
	date = date.match(/^\d{4}\-(0[1-9]|1[012])\-(0[1-9]|[12][0-9]|3[01])$/) || [date];

	if (date.length > 1) {
		date = date.slice(1);
		if (date[0][0] == "0") {
			date[0] = date[0][1];
		}
		let res = date[0] + "/" + date[1];
		return res;
	}
	return date.join("");
}

function getPrecip(forecast) {
	if (forecast.precip == "") return "N/A";
	else return forecast.precip + "%";
}

function getSkycodeEmoji(code) {
	const c = String(code || "");
	switch (c) {
		case "0":
		case "1":
		case "2":
		case "3":
		case "4":
		case "17":
		case "35":
		case "37":
		case "38":
		case "47":
			return ":thunder_cloud_rain:";
		case "5":
		case "6":
		case "7":
		case "13":
		case "14":
		case "16":
		case "42":
		case "43":
		case "15":
		case "41":
		case "46":
			return ":cloud_snow:";
		case "8":
		case "25":
			return ":snowflake:";
		case "9":
		case "10":
		case "11":
		case "12":
		case "18":
		case "40":
		case "39":
		case "45":
			return ":cloud_rain:";
		case "19":
			return ":dash:";
		case "20":
		case "21":
		case "22":
			return ":fog:";
		case "23":
		case "24":
			return ":wind_blowing_face:";
		case "26":
		case "27":
		case "29":
		case "33":
			return ":cloud:";
		case "28":
			return ":white_sun_cloud:";
		case "30":
		case "34":
			return ":partly_sunny:";
		case "31":
		case "32":
			return ":sunny:";
		case "36":
			return ":fire:";
		default:
			return ":alien:";
	}
}

function getSkycodes(forecast) {
	return forecast.map((f) => getSkycodeEmoji(f.skycodeday));
}

async function pruneQueries() {
	const queries = await db.get(`weather_queries`);
	if (!queries) return;

	for (const [key, val] of Object.entries(queries)) {
		if (Date.now() - val[1] >= 120000) {
			delete queries[key];
			console.log("PRUNED A QUERY");
		}
	}
	await db.set(`weather_queries`, queries);
}

function fetchDetails(current, location) {
	const embed = new Discord.EmbedBuilder()
		.setTitle(`${current.skytext} ${getSkycodeEmoji(current.skycode)} in ${current.observationpoint}`)
		.setColor(colors.gold)
		.setDescription(`**${current.day} (${dConvert(current.date)})**`)
		.setThumbnail(current.imageUrl)
		.addFields([
			{ name: "Temperature", value: `${current.temperature}°F`, inline: true },
			{ name: "Feels Like", value: `${current.feelslike}°F`, inline: true },
			{ name: "Humidity", value: `${current.humidity}%`, inline: true },
			{ name: "Winds", value: current.winddisplay, inline: true },
			{ name: "Observed", value: `${tConvert(current.observationtime)}`, inline: true },
		])
		.setTimestamp();

	return embed;
}

module.exports = {
	data: new SlashCommandBuilder()
		.setName("weather")
		.setDescription("Fetches the weather for a given location.")
		.addStringOption((option) => option.setName("city").setDescription("What's the weather in [city]?").setRequired(true)),
	options: "[location]",
	async execute(interaction, args, client) {
		let city = interaction.options.getString("city");
		let degreeType = "F";
		await pruneQueries();

		await weather.find(
			{
				search: city,
				degreeType: degreeType,
			},
			async function (err, result) {
				if (err || result === undefined || result.length === 0)
					return interaction.reply({
						content: `Error finding the given city: **${city}**. Please check for typos. If this is a real city then tell Ben his code broke.`,
						flags: Discord.MessageFlags.Ephemeral,
					});

				const current = result[0].current;
				const location = result[0].location;
				const forecast = result[0].forecast;

				const embed = await fetchDetails(current, location);

				const nextBtn = new ButtonBuilder().setLabel("Show Forecast").setCustomId("weather_next").setStyle("Primary");

				const backBtn = new ButtonBuilder().setLabel("Show Conditions").setCustomId("weather_back").setStyle("Primary");

				const closeBtn = new ButtonBuilder().setLabel("Close").setCustomId("weather_close").setStyle("Danger");

				const row = new ActionRowBuilder().addComponents(nextBtn, closeBtn);

				await interaction.reply({
					components: [row],
					embeds: [embed],
				});

				const message = await interaction.fetchReply();

				let queries = await db.get("weather_queries");
				if (!queries) {
					queries = {};
				}
				queries[message.id] = [[current, location, forecast], Date.now()];
				await db.set("weather_queries", queries);

				const filter = (btn) => {
					return interaction.user.id === btn.user.id && btn.message.id == message.id;
				};

				const collector = interaction.channel.createMessageComponentCollector({
					filter,
					time: 120000,
				});

				collector.on("collect", async (btn) => {
					const id = btn.customId;
					const allQueries = await db.get("weather_queries");
					const stored = allQueries?.[btn.message.id];
					const payload = Array.isArray(stored) && stored[0] && Array.isArray(stored[0]) ? stored[0] : null;
					if (!payload || payload.length < 3) {
						await btn.reply({ content: "Session expired or not found. Try /weather again.", flags: Discord.MessageFlags.Ephemeral }).catch(() => {});
						return;
					}
					const current = payload[0];
					const location = payload[1];
					const forecast = payload[2];
					const skycodes = getSkycodes(forecast);

					if (id === "weather_next") {
						const forecastEmbed = new Discord.EmbedBuilder()
							.setTitle(`Forecast for ${current.observationpoint}`)
							.setColor(colors.gold)
							.addFields([
								{
									name: `${forecast[0].day}  (${dConvert(forecast[0].date)})`,
									value: `> ${forecast[0].skytextday} \u200B ${skycodes[0]} \n High: **${forecast[0].high}°F**  |  Low: **${forecast[0].low}°F**  |  Precip: **${getPrecip(forecast[0])}**\n`,
								},
								{
									name: `${forecast[1].day}  (${dConvert(forecast[1].date)})`,
									value: `> ${forecast[1].skytextday} \u200B ${skycodes[1]} \n High: **${forecast[1].high}°F**  |  Low: **${forecast[1].low}°F**  |  Precip: **${getPrecip(forecast[1])}**\n`,
								},
								{
									name: `${forecast[2].day}  (${dConvert(forecast[2].date)})`,
									value: `> ${forecast[2].skytextday} \u200B ${skycodes[2]} \n High: **${forecast[2].high}°F**  |  Low: **${forecast[2].low}°F**  |  Precip: **${getPrecip(forecast[2])}**\n`,
								},
								{
									name: `${forecast[3].day}  (${dConvert(forecast[3].date)})`,
									value: `> ${forecast[3].skytextday} \u200B ${skycodes[3]} \n High: **${forecast[3].high}°F**  |  Low: **${forecast[3].low}°F**  |  Precip: **${getPrecip(forecast[3])}**\n`,
								},
								{
									name: `${forecast[4].day}  (${dConvert(forecast[4].date)})`,
									value: `> ${forecast[4].skytextday} \u200B ${skycodes[4]} \n High: **${forecast[4].high}°F**  |  Low: **${forecast[4].low}°F**  |  Precip: **${getPrecip(forecast[4])}**\n`,
								},
							])
							.setTimestamp();

						const row = new ActionRowBuilder().addComponents(backBtn, closeBtn);
						await interaction.editReply({
							components: [row],
							embeds: [forecastEmbed],
						});
					} else if (id === "weather_back") {
						const embed = await fetchDetails(current, location);

						const row = new ActionRowBuilder().addComponents(nextBtn, closeBtn);
						await interaction.editReply({
							components: [row],
							embeds: [embed],
						});
					} else if (id == "weather_close") {
						await interaction.deleteReply(); // Delete bot embed
					}

					btn.deferUpdate();
				});
			},
		);
	},
};
