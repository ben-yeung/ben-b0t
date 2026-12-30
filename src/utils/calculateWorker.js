// Runs in its own thread, started by calculate.js
const { parentPort, workerData } = require("worker_threads");
const math = require("mathjs");

// 14 digits hides rounding errors, so 0.1 + 0.2 is 0.3 and not 0.30000000000000004. Whole numbers stay exact.
const formatNumber = (n) => (Number.isInteger(n) ? String(n) : String(Number(n.toPrecision(14))));
const format = (value) => (typeof value === "string" ? value : math.format(value, formatNumber));

const result = math.evaluate(workerData);
// Several statements ("a = 2; a * 3") give a list of results
parentPort.postMessage(math.isResultSet(result) ? result.entries.map(format).join("\n") : format(result));
