const { create, all } = require("mathjs");
const { getJson } = require("./getJson");

// Our own mathjs instance, so the extra units don't change /calc
const math = create(all);
math.createUnit({
	mph: { definition: "1 mi/h" },
	kph: { definition: "1 km/h", aliases: ["kmh", "kmph"] },
	knot: { definition: "0.514444 m/s", aliases: ["knots", "kn"] },
	kcal: { definition: "4184 J", aliases: ["calorie", "calories"] },
});

// Everyday spellings mathjs doesn't know, or reads as something else (F = farad, C = coulomb)
const UNIT_ALIASES = {
	f: "degF", "°f": "degF", c: "degC", "°c": "degC", k: "K",
	litre: "liter", litres: "liter", metre: "meter", metres: "meter", kilometre: "kilometer", kilometres: "kilometer", centimetre: "centimeter", centimetres: "centimeter",
	kilos: "kg", kilo: "kg", pound: "lb", pounds: "lb", '"': "inch", "'": "ft",
	"fl oz": "fluidounce", floz: "fluidounce", tbsp: "tablespoon", tsp: "teaspoon",
	"sq ft": "sqft", "square feet": "sqft", "square meters": "m2", "square miles": "sqmi",
};

const CURRENCY_ALIASES = {
	$: "USD", dollar: "USD", dollars: "USD", bucks: "USD", "€": "EUR", euro: "EUR", euros: "EUR", "£": "GBP", pound: "GBP", pounds: "GBP", quid: "GBP",
	"¥": "JPY", yen: "JPY", yuan: "CNY", rmb: "CNY", "₩": "KRW", won: "KRW", "₹": "INR", rupee: "INR", rupees: "INR", "₫": "VND", dong: "VND", peso: "MXN", pesos: "MXN",
	us$: "USD", c$: "CAD", ca$: "CAD", a$: "AUD", au$: "AUD", nz$: "NZD", hk$: "HKD", s$: "SGD", nt$: "TWD", mx$: "MXN", r$: "BRL",
	"₱": "PHP", "฿": "THB", baht: "THB", "₺": "TRY", lira: "TRY", "₽": "RUB", ruble: "RUB", rubles: "RUB", "₪": "ILS", shekel: "ILS", shekels: "ILS",
	"₴": "UAH", "₦": "NGN", zł: "PLN", zloty: "PLN", franc: "CHF", francs: "CHF",
};

// Every currency's full name, so "canadian dollars" and "swiss franc" work too
const currencyNames = new Intl.DisplayNames("en", { type: "currency" });
const withoutPlural = (name) => name.toLowerCase().replace(/s$/, "");
const CURRENCY_NAMES = Object.fromEntries(Intl.supportedValuesOf("currency").map((code) => [withoutPlural(currencyNames.of(code)), code]));
Object.assign(CURRENCY_NAMES, { "american dollar": "USD", "taiwan dollar": "TWD", "taiwanese dollar": "TWD", "korean won": "KRW", "british pound sterling": "GBP", "pound sterling": "GBP" });

const CRYPTO_ALIASES = {
	bitcoin: "BTC", bitcoins: "BTC", ethereum: "ETH", ether: "ETH", solana: "SOL", dogecoin: "DOGE", litecoin: "LTC", ripple: "XRP", cardano: "ADA", tether: "USDT",
};

let rateCache = { rates: null, expiresAt: 0 };
let cryptoCache = { rates: null, expiresAt: 0 };
const CRYPTO_TTL_MS = 5 * 60 * 1000;

// https://www.exchangerate-api.com/docs/free - no key, updates daily, asks for a credit link
async function getRates() {
	if (Date.now() < rateCache.expiresAt) return rateCache.rates;
	const data = await getJson("https://open.er-api.com/v6/latest/USD");
	if (data.result !== "success") throw new Error("Exchange rate service returned an error");
	rateCache = { rates: data.rates, expiresAt: Math.max(data.time_next_update_unix * 1000, Date.now() + 60 * 60 * 1000) };
	return rateCache.rates;
}

// https://docs.cdp.coinbase.com/coinbase-app/track-apis/exchange-rates - free, no key. Also per US dollar.
async function getCryptoRates() {
	if (Date.now() < cryptoCache.expiresAt) return cryptoCache.rates;
	const { data } = await getJson("https://api.coinbase.com/v2/exchange-rates", { currency: "USD" });
	const rates = Object.fromEntries(Object.entries(data.rates).map(([code, rate]) => [code, Number(rate)]));
	cryptoCache = { rates, expiresAt: Date.now() + CRYPTO_TTL_MS };
	return rates;
}

// Fuel economy isn't a plain unit: l/100km goes down as mpg goes up. Each entry converts to or from km per liter.
const times = (factor) => ({ toKmPerL: (value) => value * factor, fromKmPerL: (value) => value / factor });
const MPG = times(1.609344 / 3.785411784);
const MPG_UK = times(1.609344 / 4.54609);
const KM_PER_L = times(1);
const L_PER_100KM = { toKmPerL: (value) => 100 / value, fromKmPerL: (value) => 100 / value };
const FUEL_UNITS = {
	mpg: MPG, "mpg us": MPG, "us mpg": MPG, "miles per gallon": MPG, "mpg uk": MPG_UK, "uk mpg": MPG_UK,
	"km/l": KM_PER_L, kpl: KM_PER_L, kml: KM_PER_L, "l/100km": L_PER_100KM, "l/100 km": L_PER_100KM,
};
const findFuel = (text) => (Object.hasOwn(FUEL_UNITS, text.toLowerCase()) ? FUEL_UNITS[text.toLowerCase()] : null);

function findUnit(text) {
	const lower = text.toLowerCase();
	// Exact spelling first because case can matter (MB = megabyte, Mb = megabit)
	for (const name of [UNIT_ALIASES[lower], text, lower]) {
		if (!name) continue;
		try {
			math.unit(1, name);
			return name;
		} catch {
			// not a unit mathjs knows, try the next spelling
		}
	}
	return null;
}

function convertUnits(amount, from, to) {
	const fromUnit = findUnit(from);
	const toUnit = findUnit(to);
	if (!fromUnit || !toUnit) return { error: `I don't know the unit or currency **${fromUnit ? to : from}**.` };
	const value = math.unit(amount, fromUnit);
	if (!value.equalBase(math.unit(1, toUnit))) return { error: `**${from}** can't be converted to **${to}**, they measure different things.` };
	return { type: "unit", value: value.toNumber(toUnit), from, to };
}

// The code for a currency's symbol, name or code. Codes aren't checked here: crypto ones have up to five letters.
function findCurrency(text) {
	const lower = text.toLowerCase();
	for (const [names, key] of [[CURRENCY_ALIASES, lower], [CRYPTO_ALIASES, lower], [CURRENCY_NAMES, withoutPlural(text)]]) {
		if (Object.hasOwn(names, key)) return names[key];
	}
	return /^[a-z]{3,5}$/i.test(text) ? text.toUpperCase() : null;
}

// Returns { type, value, from, to } or { error }. Throws if exchange rates can't be fetched.
async function convert(amount, fromText, toText) {
	const from = fromText.trim();
	const to = toText.trim();
	const [fromFuel, toFuel] = [findFuel(from), findFuel(to)];
	if (fromFuel && toFuel) {
		if (amount <= 0) return { error: "Fuel economy has to be more than zero." };
		return { type: "unit", value: toFuel.fromKmPerL(fromFuel.toKmPerL(amount)), from, to };
	}
	if (fromFuel || toFuel) return { error: `**${from}** can't be converted to **${to}**, they measure different things.` };

	// It's money only if both sides are, so "pounds to euros" is GBP but "pounds to kg" is weight
	const [fromCode, toCode] = [findCurrency(from), findCurrency(to)];
	if (fromCode && toCode && !(findUnit(from) && findUnit(to))) {
		let rates = await getRates();
		const isCrypto = !rates[fromCode] || !rates[toCode];
		if (isCrypto) rates = { ...(await getCryptoRates()), ...rates };
		if (rates[fromCode] && rates[toCode]) {
			return { type: isCrypto ? "crypto" : "currency", value: (amount / rates[fromCode]) * rates[toCode], from: fromCode, to: toCode };
		}
	}
	return convertUnits(amount, from, to);
}

module.exports = { convert };
