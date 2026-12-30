require("dotenv").config();

const config = {
	// required
	TOKEN: process.env.TOKEN,
	CLIENT_ID: process.env.CLIENT_ID,
	// core optional
	GUILD_ID: process.env.GUILD_ID || null, // dev guild to clear old duplicate commands from
	COLOR_SCHEME: parseInt(process.env.COLOR_SCHEME) || 32768,
	// identity
	BOT_NAME: process.env.BOT_NAME || "discord-bot",
	BOT_ACTIVITY: process.env.BOT_ACTIVITY || "/help",
	LOADING_EMOJI: process.env.LOADING_EMOJI || "⏳",
	// moderation
	EXCLUDED_ROLES: (process.env.EXCLUDED_ROLES || "")
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean),
	// announcements / calendar
	ANNOUNCEMENT_CHANNEL_ID: process.env.ANNOUNCEMENT_CHANNEL_ID || null,
	CALENDAR_ID: process.env.CALENDAR_ID || null,
	G_CALENDAR_CLIENT_ID: process.env.G_CALENDAR_CLIENT_ID || null,
	G_CALENDAR_CLIENT_SECRET: process.env.G_CALENDAR_CLIENT_SECRET || null,
	G_REFRESH_TOKEN: process.env.G_REFRESH_TOKEN || null,
	// other api keys
	OPENROUTER_KEY: process.env.OPENROUTER_KEY || null,
	WEBSTER_KEY: process.env.WEBSTER_KEY || null,
	BRAVE_SEARCH_KEY: process.env.BRAVE_SEARCH_KEY || null,
};

config.calendarEnabled = !!(
	config.CALENDAR_ID &&
	config.G_CALENDAR_CLIENT_ID &&
	config.G_CALENDAR_CLIENT_SECRET &&
	config.G_REFRESH_TOKEN &&
	config.ANNOUNCEMENT_CHANNEL_ID
);

module.exports = Object.freeze(config);
