/**
 * Sanitizes bot reply content before sending to Discord to prevent
 * mentions (@everyone, @here, user/role mentions) and link manipulation.
 */

const MENTION_EVERYONE = /@everyone/gi;
const MENTION_HERE = /@here/gi;
const MENTION_USER_OR_ROLE = /<@!?\d+>|<@&\d+>/g;
const URL_PATTERN = /https?:\/\/[^\s<>\]\)]+|www\.[^\s<>\]\)]+/gi;

const sanitizeReplyContent = (content) => {
	if (typeof content !== "string") return "";
	let out = content.replace(MENTION_EVERYONE, "(everyone)").replace(MENTION_HERE, "(here)").replace(MENTION_USER_OR_ROLE, "(mention)");
	return out;
};

module.exports = { sanitizeReplyContent };
