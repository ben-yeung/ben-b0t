// src/utils/calendar.js
const Discord = require("discord.js");
const config = require("../config");

function buildDateRange() {
	const currDay = new Date();
	const currDayMS = currDay.getTime();
	const timezoneOffset = currDay.getTimezoneOffset() * 60 * 1000;
	const isDaylight = timezoneOffset == "420";

	const startDate = new Date(currDayMS - timezoneOffset);
	const startDateFormatted =
		startDate.toISOString().substring(0, startDate.toISOString().length - 5) +
		(isDaylight ? "-07:00" : "-08:00");

	const endDate = new Date(currDayMS - timezoneOffset);
	endDate.setUTCHours(22, 59, 59);
	const endDateFormatted =
		endDate.toISOString().substring(0, endDate.toISOString().length - 5) +
		(isDaylight ? "-07:00" : "-08:00");

	return { startDateFormatted, endDateFormatted };
}

async function fetchTodaysEvents(calendar) {
	const { startDateFormatted, endDateFormatted } = buildDateRange();
	const res = await calendar.events.list({
		calendarId: config.CALENDAR_ID,
		timeMin: startDateFormatted,
		timeMax: endDateFormatted,
	});
	return res.data.items;
}

function buildEventEmbeds(events) {
	return events.map((event) => {
		let title = event.summary;
		let startTime = event.start.dateTime ? new Date(event.start.dateTime).toLocaleTimeString() : "";
		let endTime = event.end.dateTime ? new Date(event.end.dateTime).toLocaleTimeString() : "";

		if (startTime !== "") {
			startTime =
				startTime.substring(0, startTime.length - 6) +
				" " +
				startTime.substring(startTime.length - 2) +
				" - ";
			endTime =
				endTime.substring(0, endTime.length - 6) +
				" " +
				endTime.substring(endTime.length - 2);
		}

		const desc = event.description ? event.description : "";
		return new Discord.EmbedBuilder()
			.setTitle(title)
			.setDescription(`${startTime}${endTime} \n ${desc}`)
			.setColor(Math.floor(Math.random() * 16777214) + 1)
			.setFooter({ text: "Google Calendar" })
			.setTimestamp();
	});
}

module.exports = { buildDateRange, fetchTodaysEvents, buildEventEmbeds };
