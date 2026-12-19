import * as readline from "node:readline";
import { compileRequest, decompileCuneiform } from "@cuneibridge/core";

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: number | string | null;
  method: string;
  params?: Record<string, unknown>;
}

function send(msg: Record<string, unknown>): void {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });

rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let req: JsonRpcRequest;
  try {
    req = JSON.parse(trimmed) as JsonRpcRequest;
  } catch {
    return;
  }

  if (req.id === undefined || req.id === null) return;

  if (req.method === "initialize") {
    send({
      jsonrpc: "2.0",
      id: req.id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "cuneibridge-mcp", version: "0.1.0" },
      },
    });
    return;
  }

  if (req.method === "tools/list") {
    send({
      jsonrpc: "2.0",
      id: req.id,
      result: {
        tools: [
          {
            name: "cuneibridge_encode",
            description: "Compresses a user prompt and attaches the Cuneibridge v1 AST codec header.",
            inputSchema: {
              type: "object",
              properties: { prompt: { type: "string" } },
              required: ["prompt"],
            },
          },
          {
            name: "cuneibridge_decode",
            description: "Deterministically decodes Cuneibridge S-expression AST output into Markdown/LaTeX + X-Ray stats.",
            inputSchema: {
              type: "object",
              properties: { cuneiform: { type: "string" } },
              required: ["cuneiform"],
            },
          },
        ],
      },
    });
    return;
  }

  if (req.method === "tools/call") {
    const name = String(req.params?.name ?? "");
    const args = (req.params?.arguments ?? {}) as Record<string, unknown>;

    if (name === "cuneibridge_encode") {
      const compiled = compileRequest(String(args.prompt ?? ""), "structured_api");
      send({
        jsonrpc: "2.0",
        id: req.id,
        result: {
          content: [{ type: "text", text: `${compiled.systemHeader}\n\n${compiled.compressedUserPrompt}` }],
        },
      });
      return;
    }

    if (name === "cuneibridge_decode") {
      const telemetry = decompileCuneiform(String(args.cuneiform ?? ""));
      send({
        jsonrpc: "2.0",
        id: req.id,
        result: {
          content: [{ type: "text", text: telemetry.decodedMarkdown }],
          _meta: telemetry,
        },
      });
      return;
    }
  }

  send({
    jsonrpc: "2.0",
    id: req.id,
    error: { code: -32601, message: `Method not found: ${req.method}` },
  });
});
