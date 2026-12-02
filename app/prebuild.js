// Runs before electron-builder and writes config.default.json. A normal (publishable) build gets an empty
// config: no developer path in the installer, a fresh machine clones the library from GitHub. Only a local
// build (`--local`, `npm run dist:local`) remembers this checkout, so the app finds it without asking.
const fs = require("node:fs");
const path = require("node:path");
const lib = path.resolve(__dirname, "..");
if (!fs.existsSync(path.join(lib, "VERSION"))) throw new Error(`${lib} is not the agent-system library`);
const local = process.argv.includes("--local");
fs.writeFileSync(path.join(__dirname, "config.default.json"), JSON.stringify(local ? { libraryPath: lib } : {}, null, 2));
console.log(local ? `local build, default library: ${lib}` : "publishable build: no default library path");
