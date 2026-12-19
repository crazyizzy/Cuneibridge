import { decompileCuneiform } from "@cuneibridge/core";

const OPCODE_PATTERN = /\((DEF|LET|REQ|STEP|IFF|MAP|CHK|ALT|LOOP|ERR|SYN|RET)\b/;

function attachXRayToggle(el: HTMLElement): void {
  if (el.dataset.cbProcessed === "1") return;
  if (el.tagName === "CODE" && el.parentElement?.tagName !== "PRE") return;

  const rawText = el.innerText.trim();
  if (!OPCODE_PATTERN.test(rawText)) return;

  const telemetry = decompileCuneiform(rawText);
  if (telemetry.astStatus === "PASSTHROUGH") return;

  el.dataset.cbProcessed = "1";

  let showingRaw = false;
  const wrapper = document.createElement("div");
  wrapper.className = "cb-xray-wrapper";

  const pill = document.createElement("button");
  pill.type = "button";
  pill.className = "cb-xray-pill";
  pill.textContent = `-${telemetry.compressionRatioPercent}% TOKENS • AST ${telemetry.astStatus} • X-RAY`;

  const decodedView = document.createElement("div");
  decodedView.className = "cb-xray-decoded";
  decodedView.textContent = telemetry.decodedMarkdown;

  const prevDisplay = el.style.display;
  el.style.display = "none";

  pill.addEventListener("click", () => {
    showingRaw = !showingRaw;
    if (showingRaw) {
      decodedView.style.display = "none";
      el.style.display = prevDisplay || "";
      el.classList.add("cb-xray-raw");
    } else {
      el.style.display = "none";
      decodedView.style.display = "";
    }
  });

  wrapper.append(pill, decodedView);
  el.before(wrapper);
}

let scheduled = false;
const observer = new MutationObserver(() => {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    document.querySelectorAll<HTMLElement>("pre, .markdown").forEach(attachXRayToggle);
  });
});

observer.observe(document.body, { childList: true, subtree: true });
