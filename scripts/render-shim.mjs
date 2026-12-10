// The Render service still starts `node dist/server.js` from the repository root. Until its start
// command is changed to `node apps/bot/dist/server.js`, this shim keeps that path working.
import { mkdirSync, writeFileSync } from "node:fs";

mkdirSync("dist", { recursive: true });
writeFileSync("dist/server.js", 'import "../apps/bot/dist/server.js";\n');
