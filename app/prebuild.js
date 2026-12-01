// Runs before electron-builder: remembers where this library checkout is, so the installed app finds
// it on first start without asking (it can still be changed / cloned elsewhere at runtime).
const fs = require("node:fs");
const path = require("node:path");
const lib = path.resolve(__dirname, "..");
if (!fs.existsSync(path.join(lib, "VERSION"))) throw new Error(`${lib} is not the agent-system library`);
fs.writeFileSync(path.join(__dirname, "config.default.json"), JSON.stringify({ libraryPath: lib }, null, 2));
console.log(`default library: ${lib}`);
