// src/utils/calendar.js
const Discord = require("discord.js");
const config = require("../config");
const { TIME_ZONE, toLocal, fromLocal } = require("./timeZone");

// From now until the next midnight in TIME_ZONE, whatever time zone the bot's computer is in
function buildDateRange(now = new Date()) {
	const end = toLocal(now);
	end.setUTCHours(24, 0, 0, 0);
	return { timeMin: now.toISOString(), timeMax: fromLocal(end).toISOString() };
}

const formatTime = (dateTime) => new Date(dateTime).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: TIME_ZONE });

async function fetchTodaysEvents(calendar) {
	const { timeMin, timeMax } = buildDateRange();
	const res = await calendar.events.list({
		calendarId: config.CALENDAR_ID,
		timeMin,
		timeMax,
	});
	return res.data.items;
}

function buildEventEmbeds(events) {
	return events.map((event) => {
		let title = event.summary;
		const time = event.start.dateTime ? `${formatTime(event.start.dateTime)} - ${formatTime(event.end.dateTime)}` : ""; // all-day events have no time

		const desc = event.description ? event.description : "";
		return new Discord.EmbedBuilder()
			.setTitle(title)
			.setDescription(`${time} \n ${desc}`)
			.setColor(Math.floor(Math.random() * 16777214) + 1)
			.setFooter({ text: "Google Calendar" })
			.setTimestamp();
	});
}

module.exports = { buildDateRange, fetchTodaysEvents, buildEventEmbeds };
