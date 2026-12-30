const { MessageFlags, PermissionFlagsBits } = require("discord.js");

// Ephemeral setup-escape reply for feature-gated commands that lack their
// required config. Tailored to the caller: admins (likely the bot host) get
// the env-var details to enable it; regular users get a generic message
// pointing them at an admin, without exposing setup internals.
// envVar is one name or a list of them.
function notConfigured(interaction, { command, description, envVar }) {
	const isAdmin = interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ?? false;

	const name = command.includes(" ") ? command : `/${command}`; // right-click commands have no slash
	const envVars = [envVar].flat().map((v) => `\`${v}\``).join(", ");
	const content = isAdmin
		? `**${name}** — ${description}\n\n⚠️ This command isn't set up yet. Add ${envVars} to your \`.env\` to enable it (see \`.env.example\`).`
		: `**${name}** — ${description}\n\n⚠️ This command isn't available yet. Ask a server admin to enable it.`;

	return interaction.reply({
		content,
		flags: MessageFlags.Ephemeral,
	});
}

module.exports = { notConfigured };
