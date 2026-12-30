# ben-b0t

[![Discord.js](https://img.shields.io/badge/discord.js-v14-blue?style=for-the-badge&logo=discord)](https://www.npmjs.com/package/discord.js)
[![Node.js](https://img.shields.io/badge/Node.js-v22+-brightgreen?style=for-the-badge&logo=node.js)](https://nodejs.org/en/)

## Discord Bot written in JavaScript using discord.js v14

This project began Fall 2020 and was published to a public repo on 04/24/21

2022 Rewrite to focus on Slash Commands and Discord.js v13

2024 Rewrite to focus on complying with Discord.js v14

2026 Rewrite to focus on bot templating and modular commands enabled by API keys, abstracting guild/custom details

## 🤖 A simple, personalized Discord Bot to interact and moderate a Discord server.

Overall a very interactive project that allowed me to learn more about Data Structures, String manipulation, OAuth Flows, and REST APIs.

## ⚙️ Setup

1. `git clone <your-repo-url> && cd <repo>`
2. `npm install` (needs Node 22 or newer; `.nvmrc` picks Node 24 if you use [fnm](https://github.com/Schniz/fnm) or nvm)
3. `cp .env.example .env`
4. Fill in the required variables in `.env` (see table below).
5. `npm start`

### Environment variables

| Variable                                                                                                            | Required | Enables                                                         |
| ------------------------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------- |
| `TOKEN`                                                                                                             | ✅       | Discord bot login                                               |
| `CLIENT_ID`                                                                                                         | ✅       | Slash command registration                                      |
| `GUILD_ID`                                                                                                          | —        | Removes old duplicate commands from that server                 |
| `OPENROUTER_KEY`                                                                                                    | —        | `/ask`, `/summarize`                                            |
| `WEBSTER_KEY`                                                                                                       | —        | `/define`                                                       |
| `BRAVE_SEARCH_KEY`                                                                                                  | —        | Whole-web `/find` results (falls back to Openverse)             |
| `ANNOUNCEMENT_CHANNEL_ID` + `CALENDAR_ID` + `G_CALENDAR_CLIENT_ID` + `G_CALENDAR_CLIENT_SECRET` + `G_REFRESH_TOKEN` | —        | Daily Google Calendar event announcements (all five required)   |
| `EXCLUDED_ROLES`                                                                                                    | —        | Hide role-divider roles in `/userinfo` (comma-separated IDs)    |
| `BOT_NAME`                                                                                                          | —        | Name the bot uses in `/ask`                                     |
| `BOT_ACTIVITY`                                                                                                      | —        | "Watching" status text                                          |
| `LOADING_EMOJI`                                                                                                     | —        | Loading emoji; unicode or custom `<a:name:id>` (defaults to ⏳) |
| `COLOR_SCHEME`                                                                                                      | —        | Default embed color (decimal int)                               |

Features with unset variables are skipped gracefully; the bot runs with only `TOKEN` and `CLIENT_ID` set.

## 👾 Slash commands across moderation, information, and fun

- 🚨 **Moderation**: `clear`, `modclear` (admin commands are permission gated and hidden from everyone else)
- 🔎 **Information**: `define`, `syn`, `find` (image search via Brave Search or Openverse), `weather`, `wiki`, `convert` (currency, crypto and units), `calc`, `userinfo`, `avatar`
- ⏰ **Reminders**: `remind` pings you in the same channel at a time like `2h`, `tomorrow` or `friday at 5pm` (Pacific time, set in `src/utils/timeZone.js`), right-click a message and pick "Remind me about this" to be reminded of it, `reminders` lists yours with buttons to delete them; reminders are saved to disk and survive restarts
- 🎮 **Gaming**: `freegames` (free-to-keep PC games on Epic, Steam and GOG), `deals` (cheapest current price across PC stores)
- 🤖 **AI**: `ask`, `summarize` (powered by OpenRouter)
- 🎊 **Fun**: `8ball`, `decide`, `roll`, `say`
- 📅 **Calendar**: `checkevents` plus scheduled daily event announcements via Google Calendar API

## ✨ AI Integration (OpenRouter)

- `/ask` and `/summarize` talk to [OpenRouter](https://openrouter.ai) through the `openai` SDK, so you can point them at any supported model by setting `OPENROUTER_KEY`.
- `/summarize` reviews and summarizes recent messages in a channel (choose how many messages or hours), and supports follow-up questions by replying to the bot's message — it tracks the conversation to clarify and answer follow-ups.
- Generous daily limits, a short reply cooldown and conversation size caps guard against runaway costs; adjust `LIMITS` in `src/utils/ai.js`. Saved conversations are deleted after 30 days.
- Vision is supported: `/ask` can reason about an attached image or quoted message.
- Message logging is done via quick.db, meaning it is all stored locally and is never uploaded anywhere.
  - For a more persistent solution consider a hosted database.

## 📅 Google Calendar API Integration

- Requires Google API and Calendar IDs (see `.env.example`)
- Scheduled Cron jobs to check events from a Google Calendar.
- Posts an embed containing event title, description, and any links.
- Supports all-day events as well as scheduled events.
- Cron job can be configured to check more frequently.
- Disabled gracefully if the calendar variables are not set.

## 🧰 Debugging / Notes

- Note that some commands use the `quick.db` package (backed by SQLite).
  - Hosts without persistent disk (e.g. some PaaS free tiers) may reset this storage on restart.
  - Check with the provider FAQs to see if there is an alternative approach.
- The help command excludes some moderation / admin commands from general public access; adjust as necessary.
- Some commands may become deprecated/removed as discord.js changes.
- This repo mainly serves as a way for other developers to find inspiration for new commands and improve the ones that are currently here.
- Helpful documentation that I referenced:
  - [Discord Dev Docs on Slash Commands](https://discord.com/developers/docs/interactions/application-commands)

## 🛠 Key Dependencies

- [discord.js](https://www.npmjs.com/package/discord.js) — Discord API client (v14)
- [openai](https://www.npmjs.com/package/openai) — AI client, pointed at OpenRouter
- [googleapis](https://www.npmjs.com/package/googleapis) — Google Calendar integration
- [quick.db](https://www.npmjs.com/package/quick.db) / [better-sqlite3](https://www.npmjs.com/package/better-sqlite3) — local storage
- [mathjs](https://www.npmjs.com/package/mathjs) — `/calc` and `/convert` units
- [cron](https://www.npmjs.com/package/cron) — scheduled calendar announcements
- [dotenv](https://www.npmjs.com/package/dotenv) — environment configuration
- [ms](https://www.npmjs.com/package/ms) — human-readable durations
