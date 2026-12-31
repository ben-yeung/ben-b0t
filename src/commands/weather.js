const { SlashCommandBuilder, EmbedBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder } = require("discord.js");
const colors = require("../colors.json");
const { getWeather, describeCode } = require("../utils/weather");
const { startButtonSession } = require("../utils/buttonSession");

const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

const temp = (f) => `${Math.round(f)}°F (${Math.round(((f - 32) * 5) / 9)}°C)`;
const compass = (degrees) => COMPASS[Math.round(degrees / 45) % 8];

// Times arrive as local wall-clock strings ("2026-12-23T07:21"), so format them without any time zone shift.
function clock(local) {
	const [hours, minutes] = local.split("T")[1].split(":");
	return `${hours % 12 || 12}:${minutes} ${hours < 12 ? "AM" : "PM"}`;
}

function dayName(date) {
	return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "numeric", day: "numeric", timeZone: "UTC" });
}

function placeName({ name, admin1, country }) {
	return [...new Set([name, admin1, country])].filter(Boolean).join(", ");
}

const closeBtn = () => new ButtonBuilder().setLabel("Close").setCustomId("weather_close").setStyle(ButtonStyle.Danger);
const switchBtn = (label, id) => new ButtonBuilder().setLabel(label).setCustomId(id).setStyle(ButtonStyle.Primary);

function buildConditions({ place, current, days }) {
	const { text, emoji } = describeCode(current.weather_code);
	const [today] = days;
	const embed = new EmbedBuilder()
		.setTitle(`${emoji} ${text} in ${placeName(place)}`)
		.setColor(colors.gold)
		.addFields([
			{ name: "Temperature", value: temp(current.temperature_2m), inline: true },
			{ name: "Feels Like", value: temp(current.apparent_temperature), inline: true },
			{ name: "Humidity", value: `${current.relative_humidity_2m}%`, inline: true },
			{ name: "Today", value: `High ${temp(today.high)}\nLow ${temp(today.low)}`, inline: true },
			{ name: "Chance of Rain", value: `${today.precip ?? 0}%`, inline: true },
			{ name: "Wind", value: `${Math.round(current.wind_speed_10m)} mph ${compass(current.wind_direction_10m)}`, inline: true },
			{ name: "Sunrise / Sunset", value: `${clock(today.sunrise)} / ${clock(today.sunset)}`, inline: true },
			{ name: "Local Time", value: clock(current.time), inline: true },
		])
		.setFooter({ text: "Weather data by Open-Meteo.com" });
	return { embeds: [embed], components: [new ActionRowBuilder().addComponents(switchBtn("Show Forecast", "weather_next"), closeBtn())] };
}

function buildForecast({ place, days }) {
	const embed = new EmbedBuilder()
		.setTitle(`Forecast for ${placeName(place)}`)
		.setColor(colors.gold)
		.addFields(
			days.map((day) => {
				const { text, emoji } = describeCode(day.code);
				return { name: dayName(day.date), value: `> ${emoji} ${text}\n High: **${temp(day.high)}** | Low: **${temp(day.low)}** | Precip: **${day.precip ?? 0}%**` };
			}),
		)
		.setFooter({ text: "Weather data by Open-Meteo.com" });
	return { embeds: [embed], components: [new ActionRowBuilder().addComponents(switchBtn("Show Conditions", "weather_back"), closeBtn())] };
}

module.exports = {
	createdAt: "2022-12-02",
	updatedAt: "2026-12-30",
	data: new SlashCommandBuilder()
		.setName("weather")
		.setDescription("Fetches the weather for a given location.")
		.addStringOption((option) => option.setName("city").setDescription("City or zip code, e.g. Tokyo, 94103, or Paris, TX").setRequired(true).setMaxLength(100)),
	options: "[location]",
	async execute(interaction, args, client) {
		const city = interaction.options.getString("city");
		await interaction.deferReply();

		let weather;
		try {
			weather = await getWeather(city);
		} catch (error) {
			console.error("Weather error:", error.message);
			return interaction.editReply("Something went wrong while checking the weather. Try again in a bit.");
		}
		if (!weather) {
			return interaction.editReply({ content: `Couldn't find **${city}**. Check for typos, or add a state or country like \`Paris, TX\`.`, allowedMentions: { parse: [] } });
		}

		const message = await interaction.editReply(buildConditions(weather));
		startButtonSession(interaction, message, (btn) => btn.update(btn.customId === "weather_next" ? buildForecast(weather) : buildConditions(weather)));
	},
};
