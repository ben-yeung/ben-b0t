const { getJson } = require("./getJson");

// WMO weather codes: https://open-meteo.com/en/docs#weather_variable_documentation
const CONDITIONS = {
	0: ["Clear", "☀️"], 1: ["Mostly clear", "🌤️"], 2: ["Partly cloudy", "⛅"], 3: ["Overcast", "☁️"],
	45: ["Fog", "🌫️"], 48: ["Freezing fog", "🌫️"],
	51: ["Light drizzle", "🌦️"], 53: ["Drizzle", "🌦️"], 55: ["Heavy drizzle", "🌧️"], 56: ["Light freezing drizzle", "🌧️"], 57: ["Freezing drizzle", "🌧️"],
	61: ["Light rain", "🌦️"], 63: ["Rain", "🌧️"], 65: ["Heavy rain", "🌧️"], 66: ["Light freezing rain", "🌧️"], 67: ["Freezing rain", "🌧️"],
	71: ["Light snow", "🌨️"], 73: ["Snow", "🌨️"], 75: ["Heavy snow", "❄️"], 77: ["Snow grains", "🌨️"],
	80: ["Light showers", "🌦️"], 81: ["Showers", "🌧️"], 82: ["Violent showers", "⛈️"], 85: ["Light snow showers", "🌨️"], 86: ["Heavy snow showers", "❄️"],
	95: ["Thunderstorm", "⛈️"], 96: ["Thunderstorm with hail", "⛈️"], 99: ["Thunderstorm with heavy hail", "⛈️"],
};

function describeCode(code) {
	const [text, emoji] = CONDITIONS[code] ?? ["Unknown", "🌡️"];
	return { text, emoji };
}

const COUNTRY_ALIASES = { uk: "gb", england: "gb", scotland: "gb", wales: "gb", usa: "us", uae: "ae" };

async function geocode(name, count) {
	const data = await getJson("https://geocoding-api.open-meteo.com/v1/search", { name, count });
	return data.results || [];
}

// Finds the best match for text such as "Tokyo", "94103", "Paris, TX" or "London, UK".
async function findPlace(query) {
	const [direct] = await geocode(query, 1);
	if (direct) return direct;

	// The geocoder misses some "city, country" forms, so match the second part ourselves.
	const [city, ...rest] = query.split(",").map((part) => part.trim());
	const region = rest.at(-1)?.toLowerCase();
	if (!city || !region) return null;
	const matches = await geocode(city, 20);
	return matches.find((p) => [p.country_code, p.country, p.admin1].some((v) => [region, COUNTRY_ALIASES[region]].includes(v?.toLowerCase()))) ?? null;
}

// Returns { place, current, days } or null if the place is unknown. Free for non-commercial use, no key.
async function getWeather(query) {
	const place = await findPlace(query);
	if (!place) return null;

	const data = await getJson("https://api.open-meteo.com/v1/forecast", {
		latitude: place.latitude,
		longitude: place.longitude,
		current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m",
		daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset",
		temperature_unit: "fahrenheit",
		wind_speed_unit: "mph",
		timezone: "auto",
		forecast_days: 7,
	});

	const { daily } = data;
	const days = daily.time.map((date, i) => ({
		date,
		code: daily.weather_code[i],
		high: daily.temperature_2m_max[i],
		low: daily.temperature_2m_min[i],
		precip: daily.precipitation_probability_max[i],
		sunrise: daily.sunrise[i],
		sunset: daily.sunset[i],
	}));
	return { place, current: data.current, days };
}

module.exports = { getWeather, describeCode };
