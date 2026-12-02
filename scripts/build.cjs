"use strict";
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const output = path.join(root, "dist");
// An explicit allowlist keeps the old server binaries and unused libraries off Pages.
const files = ["index.html", "favicon.svg", "css/life.css", "js/app.js", "js/engine.js", "js/three.min.js", "LICENSE-three.txt"];
if (output !== path.resolve(root, "dist") || path.dirname(output) !== root) {
  throw new Error("Refusing to clean a build directory outside this project.");
}
fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });
for (const file of files) {
  const destination = path.join(output, file);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(path.join(root, "wwwroot", file), destination);
}
fs.writeFileSync(path.join(output, ".nojekyll"), "");
console.log(`Built ${files.length} static files in ${output}`);
