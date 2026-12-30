// The time zone calendar events and reminder times like "5pm" are in
const TIME_ZONE = "America/Los_Angeles";
const TIME_ZONE_NAME = "Pacific time";

// How far the time zone is from UTC at a given moment, in ms. Accounts for daylight saving time.
function zoneOffset(date) {
	const parts = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(date);
	const { year, month, day, hour, minute, second } = Object.fromEntries(parts.map(({ type, value }) => [type, Number(value)]));
	return Date.UTC(year, month - 1, day, hour, minute, second) - Math.floor(date.getTime() / 1000) * 1000;
}

// "Local" dates are Date objects whose UTC fields read as the time in TIME_ZONE
const toLocal = (date) => new Date(date.getTime() + zoneOffset(date));

function fromLocal(local) {
	const guess = local.getTime() - zoneOffset(local);
	return new Date(local.getTime() - zoneOffset(new Date(guess))); // again in case the clocks change in between
}

module.exports = { TIME_ZONE, TIME_ZONE_NAME, toLocal, fromLocal };
