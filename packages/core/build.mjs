import fs from "node:fs";
import path from "node:path";
import { stripTypeScriptTypes } from "node:module";

const srcDir = path.resolve("packages/core/src");
const distDir = path.resolve("packages/core/dist");

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

const files = fs
  .readdirSync(srcDir)
  .filter((f) => f.endsWith(".ts") && f !== "demo.ts" && f !== "test.ts");

for (const file of files) {
  const raw = fs.readFileSync(path.join(srcDir, file), "utf8");
  // Rewrite .ts relative imports to .js for standard Node/ESM compatibility
  const rewritten = raw.replace(/from\s+"(\.\/[^"]+)\.ts";/g, 'from "$1.js";');
  const jsOut = stripTypeScriptTypes(rewritten, { mode: "strip" });
  const outName = file.replace(/\.ts$/, ".js");
  fs.writeFileSync(path.join(distDir, outName), jsOut);
}

console.log(`[core-build] Built ${files.length} ESM modules into ${distDir}`);
