const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, InteractionContextType, MessageFlags, escapeMarkdown } = require("discord.js");
const colors = require("../colors.json");
const { searchGames, findGame, imageUrl } = require("../utils/games");
const { avatarEmoji, nameEmoji } = require("../utils/avatarEmoji");
const { saveLobby, updateLobby } = require("../utils/lobbies");
const { startButtonSession } = require("../utils/buttonSession");
const { buildAlternatives } = require("../utils/alternatives");

const BUTTON_PREFIX = "lobby_";
const CUSTOM_PREFIX = "custom:"; // marks a suggestion that uses the typed text instead of a known game
const MAX_INPUT = 100; // Discord's limit for a suggestion
const MAX_PLAYERS = 25;
const MAX_SUGGESTIONS = 25; // Discord's limit
const MAX_SIMILAR = 5; // one row of buttons

const toPlayer = async (client, member) => ({ id: member.id, name: member.displayName, emoji: await avatarEmoji(client, member) });

// lobby is { host: { id, name, avatar }, game: { id, name, image }, players: [{ id, name, emoji }] }
function buildLobby({ host, game, players }) {
	const list = players.map(({ name, emoji }) => `${emoji || nameEmoji(name)} **${escapeMarkdown(name)}**`);
	const embed = new EmbedBuilder()
		.setAuthor({ name: `${host.name} is looking for players`, iconURL: host.avatar })
		.setTitle(game.name)
		.setThumbnail(game.image)
		.setColor(colors.green_dark)
		.setDescription([`### Playing (${players.length})`, ...list].join("\n"));

	const join = new ButtonBuilder().setCustomId(`${BUTTON_PREFIX}join`).setLabel("Join").setStyle(ButtonStyle.Success);
	const leave = new ButtonBuilder().setCustomId(`${BUTTON_PREFIX}leave`).setLabel("Leave").setStyle(ButtonStyle.Danger);
	return {
		content: game.id ? `<@$${game.id}>` : "", // Discord turns this into a link to the game's profile
		embeds: [embed],
		components: [new ActionRowBuilder().addComponents(join, leave)],
	};
}

module.exports = {
	createdAt: "2026-12-30",
	data: new SlashCommandBuilder()
		.setName("lfg")
		.setDescription("Start a lobby and see who wants to play.")
		.setContexts(InteractionContextType.Guild)
		.addStringOption((option) => option.setName("game").setDescription("Pick a suggestion or type a game title to search").setRequired(true).setMaxLength(MAX_INPUT).setAutocomplete(true)),
	options: "[game]",
	async autocomplete(interaction) {
		const text = interaction.options.getFocused().trim();
		const games = await searchGames(text, MAX_SUGGESTIONS - 1);
		const suggestions = games.map(({ id, name }) => ({ name: name.slice(0, MAX_INPUT), value: id }));
		// Always offer the text itself, for games Discord doesn't know or anything else people want to do
		if (text) suggestions.push({ name: `Custom: ${text}`.slice(0, MAX_INPUT), value: `${CUSTOM_PREFIX}${text}`.slice(0, MAX_INPUT) });
		await interaction.respond(suggestions);
	},
	async execute(interaction, args, client) {
		await interaction.deferReply();
		const text = interaction.options.getString("game").trim();
		if (text.startsWith(CUSTOM_PREFIX)) return openLobby(interaction, client, customGame(text.slice(CUSTOM_PREFIX.length).trim() || "Something"));
		const { game, similar } = await findGame(text, MAX_SIMILAR);
		if (game || !similar.length) return openLobby(interaction, client, game ?? customGame(text));

		// Not a title we know, so ask before opening the lobby in case it's a typo
		const question = buildAlternatives(similar.map(({ name }) => ({ title: name })), undefined, "Did you mean one of these?");
		const asTyped = new ButtonBuilder().setCustomId("lfg_typed").setLabel(`No, use "${text.length > 50 ? `${text.slice(0, 49)}…` : text}"`).setStyle(ButtonStyle.Secondary);
		question.components.push(new ActionRowBuilder().addComponents(asTyped));
		const message = await interaction.editReply(question);
		const session = startButtonSession(
			interaction,
			message,
			async (btn) => {
				session.stop("picked"); // from here on, everyone can use the lobby's buttons
				await btn.deferUpdate();
				await openLobby(interaction, client, btn.customId === "lfg_typed" ? customGame(text) : similar[Number(btn.customId.split("_")[1])]);
			},
			() => ({ content: "No game was picked. Run `/lfg` again to start a lobby.", embeds: [], components: [] }),
		);
	},
};

const customGame = (name) => ({ id: null, name, image: null });

async function openLobby(interaction, client, game) {
	const { member } = interaction;
	const avatar = member.displayAvatarURL({ size: 256 });
	const lobby = {
		host: { id: member.id, name: member.displayName, avatar },
		game: { id: game.id, name: game.name, image: imageUrl(game) ?? avatar }, // the host's picture when there's no game art
		players: [await toPlayer(client, member)],
	};
	const message = await interaction.editReply(buildLobby(lobby));
	await saveLobby(message.id, lobby);
}

// Runs when anyone presses Join or Leave, however old the lobby is
async function handleLobbyButton(interaction, client) {
	await interaction.deferUpdate();
	const { member } = interaction;
	const tell = (content) => interaction.followUp({ content, flags: MessageFlags.Ephemeral });
	const isJoining = interaction.customId === `${BUTTON_PREFIX}join`;
	const player = isJoining ? await toPlayer(client, member) : null; // may upload a picture, so do it before waiting in line

	await updateLobby(interaction.message.id, async (lobby) => {
		if (!lobby) {
			await interaction.editReply({ components: [] }).catch(() => {}); // the message may be gone already
			await tell("This lobby has ended. Start a new one with `/lfg`.");
			return null;
		}
		const isIn = lobby.players.some(({ id }) => id === member.id);
		if (isJoining === isIn) {
			await tell(isIn ? "You're already in this lobby." : "You're not in this lobby.");
			return lobby;
		}
		if (isJoining && lobby.players.length >= MAX_PLAYERS) {
			await tell(`This lobby is full (${MAX_PLAYERS} players).`);
			return lobby;
		}

		const players = isJoining ? [...lobby.players, player] : lobby.players.filter(({ id }) => id !== member.id);
		// The lobby stays up without its host, until the last person leaves
		if (!players.length) {
			await interaction.deleteReply();
			return null;
		}
		const updated = { ...lobby, players };
		await interaction.editReply(buildLobby(updated));
		return updated;
	});
}

module.exports.BUTTON_PREFIX = BUTTON_PREFIX;
module.exports.handleLobbyButton = handleLobbyButton;
