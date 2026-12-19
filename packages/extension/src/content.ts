import { decompileCuneiform } from "@cuneibridge/core";

const OPCODE_PATTERN = /\((DEF|LET|REQ|STEP|IFF|MAP|CHK|ALT|LOOP|ERR|SYN|RET)\b/;

function attachXRayToggle(el: HTMLElement): void {
  if (el.dataset.cbProcessed === "1") return;
  const rawText = el.innerText.trim();
  if (!OPCODE_PATTERN.test(rawText)) return;

  el.dataset.cbProcessed = "1";
  const telemetry = decompileCuneiform(rawText);
  if (telemetry.astStatus === "PASSTHROUGH") return;

  let showingRaw = false;
  const pill = document.createElement("button");
  pill.className = "cb-xray-pill";
  pill.textContent = `-${telemetry.compressionRatioPercent}% TOKENS (${telemetry.estimatedRawTokens}→${telemetry.estimatedExpandedTokens}) • AST ${telemetry.astStatus} • X-RAY`;

  const body = document.createElement("div");
  body.textContent = telemetry.decodedMarkdown;

  pill.addEventListener("click", () => {
    showingRaw = !showingRaw;
    if (showingRaw) {
      body.className = "cb-xray-raw";
      body.textContent = telemetry.rawCuneiform;
    } else {
      body.className = "";
      body.textContent = telemetry.decodedMarkdown;
    }
  });

  el.replaceChildren(pill, body);
}

const observer = new MutationObserver(() => {
  document.querySelectorAll<HTMLElement>("pre, code, .markdown").forEach(attachXRayToggle);
});

observer.observe(document.body, { childList: true, subtree: true });
