const { parseDuration } = require("./parseDuration");
const { toLocal, fromLocal } = require("./timeZone");

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DEFAULT_HOUR = 9; // for a weekday without a time

const MONTHS = /(\d+)\s*(months?|mos?|years?|yrs?|y)(?![a-z])/g;
const DAY = /\b(today|tonight|tomorrow|tmrw|(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?)\b/;
const TIME = /\b(?:(\d{1,2})(?::(\d{2}))?\s*(am|pm)|(\d{1,2}):(\d{2})|(noon|midnight))\b/;

// Durations, including calendar months and years: "2h", "an hour", "1 month and 3 days"
function parseLength(text, now) {
	let months = 0;
	const rest = text.replace(/\ban?\s+(?=[a-z])/g, "1 ").replace(MONTHS, (_, amount, unit) => {
		months += Number(amount) * (unit[0] === "y" ? 12 : 1);
		return " ";
	});
	const onlyMonths = months > 0 && /^(?:\s|,|\bin\b|\band\b)*$/.test(rest);
	const ms = onlyMonths ? 0 : parseDuration(rest);
	if (ms === null) return null;
	if (!months) return now + ms;

	const local = toLocal(new Date(now));
	const day = local.getUTCDate();
	local.setUTCMonth(local.getUTCMonth() + months);
	if (local.getUTCDate() !== day) local.setUTCDate(0); // Jan 31 + 1 month is the last day of February
	return fromLocal(local).getTime() + ms;
}

// Hours and minutes, or null for invalid ones and ambiguous ones like "5:30"
function parseClock([, hour12, minute12 = "0", half, hour24, minute24, word]) {
	if (word) return { hour: word === "noon" ? 12 : 0, minute: 0 };
	if (half) {
		const [hour, minute] = [Number(hour12), Number(minute12)];
		return hour >= 1 && hour <= 12 && minute < 60 ? { hour: (hour % 12) + (half === "pm" ? 12 : 0), minute } : null;
	}
	const [hour, minute] = [Number(hour24), Number(minute24)];
	const isClear = hour > 12 || hour24.startsWith("0");
	return isClear && hour < 24 && minute < 60 ? { hour, minute } : null;
}

// Days and times of day: "tomorrow", "5pm", "friday at 17:30"
function parseMoment(text, now) {
	const time = text.match(TIME);
	const withoutTime = time ? text.replace(TIME, " ") : text;
	const day = withoutTime.match(DAY)?.[1];
	if (!/^(?:\s|,|@|\bat\b|\bon\b)*$/.test(withoutTime.replace(DAY, " "))) return null;
	if (!time && (!day || day === "today" || day === "tonight")) return null;

	const local = toLocal(new Date(now));
	const isTomorrow = day === "tomorrow" || day === "tmrw";
	const weekday = day ? WEEKDAYS.indexOf(day.slice(0, 3)) : -1;
	const clock = time ? parseClock(time) : isTomorrow ? null : { hour: DEFAULT_HOUR, minute: 0 };
	if (time && !clock) return null;

	if (clock) local.setUTCHours(clock.hour, clock.minute, 0, 0); // plain "tomorrow" keeps the current time
	if (isTomorrow) local.setTime(local.getTime() + DAY_MS);
	if (weekday >= 0) local.setTime(local.getTime() + ((weekday - local.getUTCDay() + 7) % 7) * DAY_MS);
	if (day === "tonight" && time[6] === "midnight") local.setTime(local.getTime() + DAY_MS);

	const isPast = fromLocal(local).getTime() <= now;
	if (isPast && !day) local.setTime(local.getTime() + DAY_MS);
	if (isPast && weekday >= 0) local.setTime(local.getTime() + 7 * DAY_MS);
	return fromLocal(local).getTime();
}

// Parses when something should happen into a timestamp, or null if it isn't understood.
// The result can be in the past, e.g. "today at 5pm" in the evening.
function parseWhen(text, now = Date.now()) {
	const clean = text.toLowerCase().trim();
	return parseLength(clean, now) ?? parseMoment(clean, now);
}

module.exports = { parseWhen };
