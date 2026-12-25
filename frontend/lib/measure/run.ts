import type { InputKind } from "./inputs";
import type { Mode, Point } from "./classify";
import { WORKER_SOURCE } from "./worker-source";

export interface Measurement {
  points: Point[];
  mode: Mode;
  /** The code was still busy when time ran out. */
  stopped: boolean;
  error?: string;
}

/** Silence for this long means the code is stuck on one size. */
const SILENCE_MS = 6_000;
const TOTAL_MS = 15_000;
const MAX_POINTS = 100;
const REMOVE_MS = 3_000;

/**
 * No allow-same-origin: the frame gets its own empty origin, so pasted code
 * cannot see this site's cookies, storage or page. The policy blocks every
 * network request. The worker keeps an endless loop from freezing the page.
 */
const FRAME_HTML = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:"><script>
let worker;
let sent = 0;
addEventListener("message", (event) => {
  if (event.source !== parent) return;
  if (event.data === "stop") return worker && worker.terminate();
  try {
    worker = new Worker(URL.createObjectURL(new Blob([event.data.source], { type: "text/javascript" })));
  } catch {
    return parent.postMessage({ type: "error", message: "This browser does not allow the timing sandbox." }, "*");
  }
  worker.onmessage = (message) => {
    if (++sent > 500) return worker.terminate();
    parent.postMessage(message.data, "*");
  };
  worker.onerror = (error) => parent.postMessage({ type: "error", message: String(error.message || "The code could not start.") }, "*");
  worker.postMessage(event.data.job);
});
</script>`;

const isSize = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

/** Times one function from pasted code, in this browser, at growing input sizes. */
export function measure(
  job: { code: string; name: string; kinds: InputKind[] },
  signal?: AbortSignal,
): Promise<Measurement> {
  return new Promise((resolve) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.title = "Timing sandbox";
    frame.style.display = "none";
    frame.srcdoc = FRAME_HTML;

    let points: Point[] = [];
    let mode: Mode = "doubling";
    let silence: ReturnType<typeof setTimeout>;
    let ended = false;

    const end = (outcome: { stopped: boolean; error?: string }) => {
      ended = true;
      clearTimeout(silence);
      clearTimeout(total);
      window.removeEventListener("message", onMessage);
      signal?.removeEventListener("abort", stop);
      frame.contentWindow?.postMessage("stop", "*");
      // Dropping the frame while its worker is mid-loop can crash the tab.
      setTimeout(() => frame.remove(), REMOVE_MS);
      resolve({ points, mode, ...outcome });
    };
    const stop = () => end({ stopped: true });
    const listen = () => {
      clearTimeout(silence);
      silence = setTimeout(stop, SILENCE_MS);
    };

    // The sender is untrusted code, so every field is checked.
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow || typeof event.data !== "object" || !event.data) return;
      const data = event.data as Record<string, unknown>;
      listen();
      if (data.type === "point" && isSize(data.n) && isSize(data.ms) && points.length < MAX_POINTS) {
        points.push({ n: data.n, ms: data.ms });
      } else if (data.type === "restart") {
        points = [];
        mode = "stepping";
      } else if (data.type === "done") end({ stopped: false });
      else if (data.type === "error") {
        end({ stopped: false, error: String(data.message).slice(0, 200) });
      }
    };

    const total = setTimeout(stop, TOTAL_MS);
    window.addEventListener("message", onMessage);
    signal?.addEventListener("abort", stop);
    listen();
    frame.addEventListener(
      "load",
      () => {
        if (ended) return;
        frame.contentWindow?.postMessage(
          {
            source: WORKER_SOURCE,
            job: { ...job, code: job.code.replace(/^\s*export\s+(?:default\s+)?(?=\S)/gm, "") },
          },
          "*",
        );
      },
      { once: true },
    );
    document.body.append(frame);
  });
}
