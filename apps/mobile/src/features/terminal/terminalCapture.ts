import { extractTerminalUrls, isTerminalUrl } from "@t3tools/shared/terminalLinks";

/** What a native surface reports for a capture request. Older native builds send only `text`. */
export interface NativeTerminalCaptureEvent {
  /** Viewport rows joined with newlines; a soft-wrapped line is split across rows. */
  readonly text: string;
  /** Viewport logical lines, soft-wrapped rows joined. */
  readonly unwrappedText?: string;
  /** OSC 8 hyperlink targets on screen, whatever their display text. */
  readonly hyperlinks?: ReadonlyArray<string>;
}

export interface TerminalCapture {
  readonly text: string;
  /** Web links only: terminal output is untrusted, so no other scheme is offered. */
  readonly links: ReadonlyArray<string>;
}

function captureFrom(text: string, hyperlinks: ReadonlyArray<string>): TerminalCapture {
  const links = new Set(extractTerminalUrls(text));
  for (const hyperlink of hyperlinks) {
    if (isTerminalUrl(hyperlink)) links.add(hyperlink);
  }
  return { text, links: [...links] };
}

export function resolveTerminalCapture(event: NativeTerminalCaptureEvent): TerminalCapture {
  return captureFrom(event.unwrappedText ?? event.text, event.hyperlinks ?? []);
}

const FALLBACK_CAPTURE_MAX_LINES = 500;
const OSC_8_PATTERN = /\u001b\]8;[^;\u0007\u001b]*;([^\u0007\u001b]*)(?:\u0007|\u001b\\)/gu;
const CONTROL_SEQUENCE_PATTERN =
  /\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b\[[0-?]*[ -/]*[@-~]|\u001b[@-Z\\-_]|[\u0000-\u0008\u000b-\u001f\u007f]/gu;

/**
 * For the text fallback surface, which shows raw output: the last lines with escape
 * sequences removed and carriage-return overwrites applied, plus their OSC 8 targets.
 */
export function captureFromRawOutput(raw: string): TerminalCapture {
  const lines = raw.replace(/\r\n/gu, "\n").split("\n").slice(-FALLBACK_CAPTURE_MAX_LINES);
  const recent = lines.join("\n");
  const hyperlinks = Array.from(recent.matchAll(OSC_8_PATTERN), (match) => match[1] ?? "");
  const text = lines
    .map((line) => {
      const visible = line.slice(line.lastIndexOf("\r") + 1);
      return (visible.length > 0 ? visible : line).replace(CONTROL_SEQUENCE_PATTERN, "").trimEnd();
    })
    .join("\n")
    .replace(/\n+$/u, "");
  return captureFrom(text, hyperlinks);
}
