const { MessageFlags } = require("discord.js");

const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000 - 60 * 1000; // Discord won't bulk delete anything older than two weeks
const MAX_FETCHES = 5; // how far back to look, in pages of 100 messages

// Deletes the newest messages that match and tells the person privately how many it was
async function clearMessages(interaction, amount, matches = () => true) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	try {
		const toDelete = [];
		let reachedOld = false;
		let before;
		for (let i = 0; i < MAX_FETCHES && toDelete.length < amount && !reachedOld; i++) {
			const page = await interaction.channel.messages.fetch({ limit: 100, before });
			for (const message of page.values()) {
				reachedOld = Date.now() - message.createdTimestamp > MAX_AGE_MS;
				if (reachedOld || toDelete.length === amount) break;
				if (matches(message)) toDelete.push(message);
			}
			if (page.size < 100) break;
			before = page.lastKey();
		}

		if (toDelete.length) await interaction.channel.bulkDelete(toDelete);
		const count = toDelete.length;
		const note = reachedOld && count < amount ? " Discord doesn't let me delete messages older than two weeks." : "";
		return await interaction.editReply(count ? `Deleted ${count} message${count === 1 ? "" : "s"}.${note}` : `I didn't find any messages to delete.${note}`);
	} catch (error) {
		console.error("Clear error:", error.message);
		return interaction.editReply("I couldn't delete those. Check that I have the Manage Messages permission here.");
	}
}

module.exports = { clearMessages };
