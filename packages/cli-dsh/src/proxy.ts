import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import {
  compileRequest,
  decompileCuneiform,
  decompileNodes,
  resolveCapabilityProfile,
  StreamingParser,
} from "../../core/src/index.ts";

const MAX_BODY_BYTES = 1024 * 1024;

interface ChatMessage {
  role: string;
  content: string;
}

interface ChatCompletionRequest {
  model?: string;
  messages?: ChatMessage[];
  stream?: boolean;
  [key: string]: unknown;
}

export function startProxyServer(
  port = Number(process.env.CUNEIBRIDGE_PORT ?? 8787),
  upstreamBase = process.env.CUNEIBRIDGE_UPSTREAM ?? "http://localhost:11434/v1"
): http.Server {
  const profile = resolveCapabilityProfile(upstreamBase);
  const requiredApiKey = process.env.CUNEIBRIDGE_API_KEY?.trim();

  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin && !origin.startsWith("http://localhost") && !origin.startsWith("http://127.0.0.1")) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Forbidden cross-origin request" }));
      return;
    }

    if (requiredApiKey) {
      const auth = req.headers.authorization ?? "";
      if (auth !== `Bearer ${requiredApiKey}`) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Unauthorized" }));
        return;
      }
    }

    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", mode: profile.mode, upstream: upstreamBase }));
      return;
    }

    if (req.method !== "POST" || !req.url?.endsWith("/chat/completions")) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not found. Use POST /v1/chat/completions" }));
      return;
    }

    const bodyChunks: Buffer[] = [];
    let totalBytes = 0;
    for await (const chunk of req) {
      const buf = Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > MAX_BODY_BYTES) {
        res.writeHead(413, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Payload too large (max 1 MB)" }));
        req.destroy();
        return;
      }
      bodyChunks.push(buf);
    }

    let payload: ChatCompletionRequest;
    try {
      payload = JSON.parse(Buffer.concat(bodyChunks).toString("utf8")) as ChatCompletionRequest;
    } catch {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Invalid JSON body" }));
      return;
    }

    const messages = Array.isArray(payload.messages)
      ? payload.messages.filter((m) => m && typeof m.role === "string" && typeof m.content === "string")
      : [];

    while (messages.length > 0 && messages[messages.length - 1]?.role === "assistant") {
      messages.pop();
    }

    const lastUserIdx = messages.map((m) => m.role).lastIndexOf("user");
    if (lastUserIdx !== -1 && messages[lastUserIdx]) {
      const compiled = compileRequest(messages[lastUserIdx]!.content, profile.mode);
      messages[lastUserIdx] = {
        role: "user",
        content: compiled.compressedUserPrompt,
      };
      messages.unshift({
        role: "system",
        content: compiled.systemHeader,
      });
    }

    const usePrefill = profile.mode === "strict_gbnf" || profile.mode === "structured_api";
    if (usePrefill) {
      messages.push({ role: "assistant", content: "(" });
    }

    const upstreamUrl = `${upstreamBase.replace(/\/$/, "")}/chat/completions`;
    const gbnfPath = path.resolve("grammar/cuneibridge.gbnf");
    const attachGrammar =
      profile.supportsGrammarConstrainedDecoding &&
      !upstreamBase.includes("11434") &&
      fs.existsSync(gbnfPath);
    const extraFields = attachGrammar ? { grammar: fs.readFileSync(gbnfPath, "utf8") } : {};

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (req.headers.authorization && !requiredApiKey) {
      headers.Authorization = req.headers.authorization;
    }

    let upstreamRes: Response;
    try {
      upstreamRes = await fetch(upstreamUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({ ...extraFields, ...payload, messages }),
      });
    } catch (err) {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: `Upstream unreachable at ${upstreamUrl}`, detail: String(err) }));
      return;
    }

    if (!payload.stream) {
      const data = (await upstreamRes.json()) as Record<string, unknown>;
      const choices = Array.isArray(data.choices) ? (data.choices as Array<Record<string, unknown>>) : [];
      const firstChoice = choices[0];
      const msg = firstChoice?.message as { content?: string } | undefined;

      if (msg && typeof msg.content === "string") {
        const fullRaw = usePrefill && !msg.content.trimStart().startsWith("(") ? `(${msg.content}` : msg.content;
        const telemetry = decompileCuneiform(fullRaw);
        msg.content = telemetry.decodedMarkdown;
        data.cuneibridge_xray = telemetry;
      }

      res.writeHead(upstreamRes.status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
      return;
    }

    res.writeHead(upstreamRes.status, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });

    if (!upstreamRes.body) {
      res.end("data: [DONE]\n\n");
      return;
    }

    const streamer = new StreamingParser();
    if (usePrefill) streamer.feed("(");
    const decoder = new TextDecoder();
    let sseBuffer = "";

    for await (const rawChunk of upstreamRes.body) {
      sseBuffer += decoder.decode(rawChunk, { stream: true });
      const lines = sseBuffer.split("\n");
      sseBuffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const dataStr = trimmed.slice(5).trim();

        if (dataStr === "[DONE]") {
          const flushed = streamer.flush();
          if (flushed.length > 0) {
            const md = `${decompileNodes(flushed, "", streamer.wasRepaired()).decodedMarkdown}\n`;
            const finalEvt = {
              id: "cb-flush",
              object: "chat.completion.chunk",
              choices: [{ index: 0, delta: { content: md }, finish_reason: null }],
            };
            res.write(`data: ${JSON.stringify(finalEvt)}\n\n`);
          }
          res.write("data: [DONE]\n\n");
          continue;
        }

        try {
          const parsedEvt = JSON.parse(dataStr) as {
            choices?: Array<{ delta?: { content?: string }; [k: string]: unknown }>;
            [k: string]: unknown;
          };
          const deltaText = parsedEvt.choices?.[0]?.delta?.content;
          if (typeof deltaText === "string" && deltaText.length > 0) {
            const readyNodes = streamer.feed(deltaText);
            if (readyNodes.length > 0) {
              const md = `${decompileNodes(readyNodes, "", false).decodedMarkdown}\n`;
              parsedEvt.choices![0]!.delta!.content = md;
              res.write(`data: ${JSON.stringify(parsedEvt)}\n\n`);
            }
          } else {
            res.write(`data: ${JSON.stringify(parsedEvt)}\n\n`);
          }
        } catch {
          res.write(`${line}\n\n`);
        }
      }
    }

    res.end();
  });

  server.listen(port, "127.0.0.1", () => {
    console.log(`[cuneibridge-proxy] Listening on http://localhost:${port}/v1`);
    console.log(`[cuneibridge-proxy] Upstream: ${upstreamBase} (${profile.mode})`);
  });

  return server;
}
