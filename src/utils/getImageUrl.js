/**
 * Resolves the best image/GIF URL from a Discord message or from plain text
 * so vision can be used (e.g. for "Ask about this message" or /ask with a link).
 */

const IMAGE_EXT = /\.(gif|webp|png|jpe?g)(\?.*)?$/i;
const KNOWN_IMAGE_HOSTS = /(?:media\.tenor\.com|i\.giphy\.com|media\.giphy\.com|i\.imgur\.com|cdn\.discordapp\.com)/i;
const URL_IN_TEXT = /https?:\/\/[^\s<>\]\)]+/gi;

function isLikelyImageUrl(url) {
	if (!url || typeof url !== "string") return false;
	try {
		const u = new URL(url);
		const pathQuery = u.pathname + u.search;
		if (IMAGE_EXT.test(pathQuery)) return true;
		if (KNOWN_IMAGE_HOSTS.test(u.hostname)) return true;
		return false;
	} catch {
		return false;
	}
}

function getFirstEmbedImageUrl(message) {
	if (!message?.embeds?.length) return undefined;
	for (const embed of message.embeds) {
		const imgUrl = embed.image?.url ?? embed.thumbnail?.url;
		if (imgUrl) return imgUrl;
	}
	return undefined;
}

function getImageUrlFromContent(text) {
	if (!text || typeof text !== "string") return undefined;
	const urls = text.match(URL_IN_TEXT);
	if (!urls?.length) return undefined;
	return urls.find(isLikelyImageUrl);
}

function getImageUrlFromMessage(message) {
	if (!message) return undefined;
	const attachment = message.attachments?.find((a) => a.contentType?.startsWith("image/"));
	if (attachment?.url) return attachment.url;
	const embedUrl = getFirstEmbedImageUrl(message);
	if (embedUrl) return embedUrl;
	return getImageUrlFromContent(message.content);
}

module.exports = {
	getImageUrlFromMessage,
	getImageUrlFromContent,
	isLikelyImageUrl,
};
