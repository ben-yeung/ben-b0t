const UNIT_MS = { s: 1000, m: 60 * 1000, h: 60 * 60 * 1000, d: 24 * 60 * 60 * 1000, w: 7 * 24 * 60 * 60 * 1000 };
const PART = /(\d+(?:\.\d+)?)\s*(weeks?|wks?|w|days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)(?![a-z])/gi;

// Parses text such as "2h", "1h30m", "in 2 days" or "1 day and 3 hours" into milliseconds.
// Returns null if any part of it isn't understood.
function parseDuration(text) {
	let total = 0;
	const leftover = text.toLowerCase().replace(/(\d)([a-z]+)(?=\d)/g, "$1$2 ").replace(PART, (_, amount, unit) => {
		total += Number(amount) * UNIT_MS[unit[0]];
		return " ";
	});
	const understood = /^(?:\s|,|\bin\b|\band\b)*$/.test(leftover);
	return understood && total > 0 ? Math.round(total) : null;
}

module.exports = { parseDuration };
