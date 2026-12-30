const { Worker } = require("worker_threads");
const path = require("path");

const TIMEOUT_MS = 5000; // hard cap, includes loading mathjs
const MAX_MEMORY_MB = 256;

// Works out an expression in a separate thread, so a slow or endless one can't freeze the bot.
// Resolves to the result as text. Rejects if it's invalid, needs too much memory, or hits the
// time cap (error.timedOut is true).
function calculate(expression) {
	return new Promise((resolve, reject) => {
		const worker = new Worker(path.join(__dirname, "calculateWorker.js"), {
			workerData: expression,
			env: {}, // the worker has no use for the bot's keys
			resourceLimits: { maxOldGenerationSizeMb: MAX_MEMORY_MB },
		});
		const timer = setTimeout(() => {
			reject(Object.assign(new Error("Calculation took too long"), { timedOut: true }));
			worker.terminate();
		}, TIMEOUT_MS);
		worker.once("message", resolve);
		worker.once("error", reject);
		worker.once("exit", () => {
			clearTimeout(timer);
			reject(new Error("Calculation stopped without a result")); // ignored if it already finished
		});
	});
}

module.exports = { calculate, TIMEOUT_MS };
