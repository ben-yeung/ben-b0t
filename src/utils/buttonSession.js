const { ComponentType, MessageFlags } = require("discord.js");

const SESSION_MS = 120000;

// Handles button clicks on a command's reply for two minutes. Only the person who ran the
// command can use them, a customId ending in "_close" deletes the reply, and every other
// click goes to onClick. When time runs out the reply is edited to expiredReply().
function startButtonSession(interaction, message, onClick, expiredReply = () => ({ components: [] })) {
	const collector = message.createMessageComponentCollector({ componentType: ComponentType.Button, time: SESSION_MS });

	collector.on("collect", async (btn) => {
		try {
			if (btn.user.id !== interaction.user.id) {
				return await btn.reply({ content: `Only the person who ran this can use these buttons. Try /${interaction.commandName} yourself!`, flags: MessageFlags.Ephemeral });
			}
			if (btn.customId.endsWith("_close")) {
				collector.stop("closed");
				await btn.deferUpdate();
				return await interaction.deleteReply();
			}
			await onClick(btn);
		} catch (error) {
			console.error(`/${interaction.commandName} button error:`, error);
		}
	});

	collector.on("end", (_, reason) => {
		if (reason !== "time") return;
		interaction.editReply(expiredReply()).catch(() => {}); // the message may have been deleted
	});

	return collector;
}

module.exports = { startButtonSession };
