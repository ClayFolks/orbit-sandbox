// Copies canonical JSON data and the shared physics engine into web/ and mobile/.
// Run after editing anything in /data or web/js/physics.js: npm run sync
import { copyFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const copies = [];
for (const name of ["presets", "settings"]) {
  copies.push(["data/" + name + ".json", "web/data/" + name + ".json"]);
  copies.push(["data/" + name + ".json", "mobile/data/" + name + ".json"]);
}
copies.push(["web/js/physics.js", "mobile/src/physics.js"]);

for (const [from, toRel] of copies) {
  const to = path.join(root, toRel);
  mkdirSync(path.dirname(to), { recursive: true });
  copyFileSync(path.join(root, from), to);
  console.log("synced " + from + " -> " + toRel);
}
