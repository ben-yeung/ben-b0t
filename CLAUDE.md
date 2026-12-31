# Project guide

A Discord bot in plain JavaScript (CommonJS) on discord.js v14 and Node 22+. There's no build step and no test suite.

- `src/index.js`: startup and all event handling
- `src/commands/`: one file per command, loaded automatically
- `src/utils/`: everything shared, or too long to keep in a command
- `src/config.js`: the only file that reads `process.env`
- `src/deploy.js`: registers every command with Discord at startup

## Adding or changing a command

Copy the shape of `roll.js` (simple) or `wiki.js` (API call and buttons). Don't start from `src/command_template.js`, which is out of date.

```js
module.exports = {
	createdAt: "2026-12-30",
	data: new SlashCommandBuilder().setName("example").setDescription("What it does, in one sentence."),
	options: "[required] (optional)", // shown in /help, "" if there are none
	async execute(interaction, args, client) {},
};
```

- **Dates:** `/help` tags commands as New or Updated for three months. Set `createdAt` to today on a new command. Set `updatedAt` to today when people using a command would notice the change, not for refactors. Do this without being asked; a missing date fails silently.
- **README:** add new commands to the list there, and correct it when behavior changes.
- **Options:** give text options a `setMaxLength`, numbers a min and max, and put examples in the description.
- **Server-only commands:** `.setContexts(InteractionContextType.Guild)`.
- **Admin commands:** set `setDefaultMemberPermissions`, check the permission again inside `execute`, and add the name to `exclusions` in `help.js`.
- Import builders from `discord.js`, not `@discordjs/builders`.
- Changing a command's name, options or descriptions can leave open Discord apps with an outdated copy until they're reloaded.

## Replying

- Discord allows 3 seconds. Call `deferReply()` before any API call or slow work, then `editReply()`.
- Send errors only one person needs with `flags: MessageFlags.Ephemeral`, never `ephemeral: true`. Whether a deferred reply is private is decided by `deferReply`.
- Catch failures where they happen: `console.error("Weather error:", error.message)`, then a friendly message such as "Something went wrong while checking the weather. Try again in a bit."
- Say what to do next when input isn't understood, with an example that works.
- Nothing pings by default (set on the client in `index.js`). A message that should ping must set its own `allowedMentions`, limited to the people it's for.
- Stay within Discord's limits: 2,000 characters a message, 4,096 an embed description, 1,024 an embed field, 5 buttons a row, 25 suggestions.
- Never use a server's custom emojis, which show as plain text elsewhere. Use standard ones, or `emoji("name")` for any that can be swapped for the bot's own uploaded emoji.
- Embed colors come from `src/colors.json` or `config.COLOR_SCHEME`. Credit the data source in the footer or description.

## Use what's already here

| Need | Use |
| --- | --- |
| Fetch JSON | `getJson` (10 second timeout, throws on errors). Prefer APIs that need no key |
| Buttons for whoever ran the command | `startButtonSession` (2 minutes; ids ending in `_close` delete the reply) |
| "Not what you meant?" choices | `alternativesButton`, `buildAlternatives` |
| A feature with a missing key | `notConfigured` |
| Read "2h" or "friday at 5pm" | `parseWhen` |
| Replaceable emojis | `emoji("loading")`. Add new names with a standard default in `emojis.js`, and to the README list |
| Time zones | `timeZone.js`, never the computer's own. Show times as `<t:SECONDS:R>` |
| Game titles and short names like "gta" | `games.js` (Discord's list), `deals.js` (store prices) |
| Any AI request | `checkDailyLimit` first, then `createCompletion`, then `sanitizeReplyContent` on the answer |
| People in AI requests and answers | Write them as `<@id>` and pass `guild` to `createCompletion`, which sends labels instead. Use `showNames` on the answer before posting, but save it without. Never put names in a prompt yourself |

## Buttons, forms and saved data

- Buttons that anyone can use, or that must survive a restart, and all form submissions are handled in `interactionCreate` in `index.js`. Give their ids a prefix no other button uses, and export the prefix and handler from the command file. See `lfg.js`.
- Save data with quick.db in its own table: `new QuickDB().table("lobbies")`. Don't add to the default table, which holds AI conversations and is cleaned up by shape.
- Delete old data in `pruneOldData` in `index.js`.
- If several people can change the same record at once, queue the changes as `updateLobby` does.
- Run anything a user could make slow, such as math, in a worker with a time limit. See `calculate.js`.

## Settings

Only `TOKEN` and `CLIENT_ID` are required. For a new optional variable:

1. Read it in `config.js` with a default or `null`.
2. Document it in `.env.example` and the README table.
3. Make the feature fall back to something else, or reply with `notConfigured`. The bot must still start without it.

Never hardcode server, channel, role or user ids.

## Style

- Tabs, double quotes, semicolons, `const` by default. A few older files use two spaces; match the file you're in.
- Named constants at the top for limits and times, with units in the name (`TIMEOUT_MS`).
- Short functions, early returns, and small `build...` functions that return a whole message.
- Comments are brief and explain why, not what.
- Messages to users are short, plain and friendly.
- `.eslintrc.json` doesn't match the code (it wants single quotes, for example). Don't reformat files to satisfy it.
- Avoid new dependencies when a few lines or an existing package will do.
- Commit messages: `feat:`, `fix:`, `chore:`, `docs:` or `style:`, then a plain description.

## Checking your work

This confirms every command loads and is valid, without going online. Run it from a temporary folder, since loading some commands creates `json.sqlite` in the current one:

```bash
node -e 'const d=process.argv[1]+"/src/commands/";for(const f of require("fs").readdirSync(d))require(d+f).data.toJSON();console.log("ok");process.exit()' /path/to/repo
```

Then run the changed command's `execute` with a stand-in interaction. Include bad input, a failed API call and missing optional settings. `npm start` logs in for real and re-registers the commands.
