const { randomInt } = require("crypto");

const MAX_DICE = 100; // in one roll
const MAX_SIDES = 1000;
const MAX_NUMBER = 1000000;

const TERM = /([+-]?)(?:(\d*)d(\d+|%)|(\d+))/gy;

// Rolls dice notation such as "d20", "2d6+3" or "1d8 + 2d4 - 1".
// Returns { total, parts } where parts are texts like "2d6: 4, 1", or { error }.
function rollDice(text) {
	const notation = text.toLowerCase().trim().replace(/\s*([+-])\s*/g, "$1");
	const terms = [...notation.matchAll(TERM)];
	const isValid = terms.map(([term]) => term).join("") === notation && terms.every(([, sign], i) => i === 0 || sign);
	if (!terms.length || !isValid || !notation.includes("d")) return { error: "I couldn't read that. Try something like `d20`, `2d6+3` or `coin`." };

	let total = 0;
	let dice = 0;
	const parts = [];
	for (const [, sign, countText, sidesText, number] of terms) {
		const direction = sign === "-" ? -1 : 1;
		if (number) {
			if (Number(number) > MAX_NUMBER) return { error: `Numbers can be up to ${MAX_NUMBER.toLocaleString("en-US")}.` };
			total += direction * Number(number);
			continue;
		}
		const count = countText === "" ? 1 : Number(countText);
		const sides = sidesText === "%" ? 100 : Number(sidesText);
		dice += count;
		if (count < 1 || dice > MAX_DICE) return { error: `You can roll 1 to ${MAX_DICE} dice at once.` };
		if (sides < 2 || sides > MAX_SIDES) return { error: `Dice can have 2 to ${MAX_SIDES.toLocaleString("en-US")} sides.` };
		const rolls = Array.from({ length: count }, () => randomInt(1, sides + 1));
		total += direction * rolls.reduce((sum, roll) => sum + roll, 0);
		parts.push(`${sign === "-" ? "-" : ""}${count}d${sides}: ${rolls.join(", ")}`);
	}
	return { total, parts };
}

const flipCoin = () => (randomInt(2) ? "Heads" : "Tails");

module.exports = { rollDice, flipCoin };
