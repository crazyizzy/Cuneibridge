#!/usr/bin/env node
import {
  compileRequest,
  decompileCuneiform,
  resolveCapabilityProfile,
} from "../../core/src/index.ts";
import { startProxyServer } from "./proxy.ts";

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const command = args[0] ?? "decode";

  if (command === "serve") {
    const portArg = args.find((a) => a.startsWith("--port="))?.split("=")[1];
    const upstreamArg = args.find((a) => a.startsWith("--upstream="))?.split("=")[1];
    startProxyServer(
      portArg ? Number(portArg) : undefined,
      upstreamArg
    );
    return;
  }

  const inlineText = args.slice(1).join(" ").trim();
  const input = inlineText.length > 0 ? inlineText : await readStdin();

  if (!input.trim()) {
    console.error("Usage: echo '(DEF x ℝ) (RET x)' | node packages/cli-dsh/src/cli.ts <encode|decode|inspect|serve>");
    process.exit(1);
  }

  if (command === "encode") {
    const profile = resolveCapabilityProfile(process.env.CUNEIBRIDGE_TARGET ?? "api");
    const compiled = compileRequest(input, profile.mode);
    process.stdout.write(`${compiled.systemHeader}\n\n${compiled.compressedUserPrompt}\n`);
    return;
  }

  const telemetry = decompileCuneiform(input);

  if (command === "inspect") {
    process.stdout.write(`${JSON.stringify(telemetry, null, 2)}\n`);
    return;
  }

  process.stdout.write(`${telemetry.decodedMarkdown}\n`);
}

main();
