import fs from "node:fs";
import path from "node:path";
import { stripTypeScriptTypes } from "node:module";

const extDir = path.resolve("packages/extension");
const coreDir = path.resolve("packages/core/src");
const distDir = path.join(extDir, "dist");

fs.mkdirSync(distDir, { recursive: true });

// Order matters for single-file concatenation
const coreFiles = [
  "opcodes.ts",
  "capabilities.ts",
  "lexer.ts",
  "parser.ts",
  "compiler.ts",
  "decompiler.ts",
];

let bundle = "// Cuneibridge Manifest V3 Bundle (Generated)\n(() => {\n";

for (const file of coreFiles) {
  const rawTs = fs.readFileSync(path.join(coreDir, file), "utf8");
  const stripped = stripTypeScriptTypes(rawTs, { mode: "strip" })
    .replace(/^import\s+.*?;?\s*$/gm, "")
    .replace(/^export\s+(?=(const|function|class|let|var)\b)/gm, "");
  bundle += `\n// --- core/${file} ---\n${stripped}\n`;
}

const contentTs = fs.readFileSync(path.join(extDir, "src/content.ts"), "utf8");
const contentJs = stripTypeScriptTypes(contentTs, { mode: "strip" })
  .replace(/^import\s+.*?;?\s*$/gm, "");

bundle += `\n// --- extension/content.ts ---\n${contentJs}\n})();\n`;

fs.writeFileSync(path.join(distDir, "content.js"), bundle);
fs.copyFileSync(path.join(extDir, "src/hud.css"), path.join(distDir, "hud.css"));

const manifest = JSON.parse(fs.readFileSync(path.join(extDir, "manifest.json"), "utf8"));
manifest.content_scripts[0].js = ["content.js"];
manifest.content_scripts[0].css = ["hud.css"];
fs.writeFileSync(path.join(distDir, "manifest.json"), JSON.stringify(manifest, null, 2));

console.log(`[extension-build] Bundled Manifest V3 extension into ${distDir}`);
