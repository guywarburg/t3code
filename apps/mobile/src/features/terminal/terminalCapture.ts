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

// Whitespace, controls and bidi overrides would make the listed link read differently from
// the one that opens; a link also needs a host.
const UNSAFE_LINK_CHARACTER =
  /[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/u;
const LINK_WITH_HOST = /^https?:\/\/(?:[^/?#@]*@)?[^/?#@]+(?:[/?#]|$)/iu;

function isListableLink(url: string): boolean {
  return isTerminalUrl(url) && LINK_WITH_HOST.test(url) && !UNSAFE_LINK_CHARACTER.test(url);
}

function captureFrom(text: string, hyperlinks: ReadonlyArray<string>): TerminalCapture {
  const links = new Set([...extractTerminalUrls(text), ...hyperlinks].filter(isListableLink));
  return { text, links: [...links] };
}

export function resolveTerminalCapture(event: NativeTerminalCaptureEvent): TerminalCapture {
  return captureFrom(event.unwrappedText ?? event.text, event.hyperlinks ?? []);
}

// About the most rows a native viewport holds; the sheet does not virtualize its lines.
const FALLBACK_CAPTURE_MAX_LINES = 200;
const OSC_8_PATTERN = /\u001b\]8;[^;\u0007\u001b]*;([^\u0007\u001b]*)(?:\u0007|\u001b\\)/gu;
// OSC, then DCS/SOS/PM/APC strings, CSI, charset designations such as tput's `ESC ( B`,
// single-character escapes, and the remaining C0 controls.
const CONTROL_SEQUENCE_PATTERN =
  /\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[PX^_][^\u001b]*\u001b\\|\u001b\[[0-?]*[ -/]*[@-~]|\u001b[()*+\-./][ -~]|\u001b[ -/]*[0-~]|[\u0000-\u0008\u000b-\u001f\u007f]/gu;

/**
 * For the text fallback surface, which shows raw output: the last lines with escape
 * sequences removed and carriage-return overwrites applied, plus their OSC 8 targets.
 */
export function captureFromRawOutput(raw: string): TerminalCapture {
  // Each carriage return redraws its line, so only the text after the last one is on screen.
  const visibleLines = raw
    .replace(/\r\n/gu, "\n")
    .split("\n")
    .slice(-FALLBACK_CAPTURE_MAX_LINES)
    .map((line) => {
      const drawn = line.replace(/\r+$/u, "");
      return drawn.slice(drawn.lastIndexOf("\r") + 1);
    });
  const hyperlinks = visibleLines.flatMap((line) =>
    Array.from(line.matchAll(OSC_8_PATTERN), (match) => match[1] ?? ""),
  );
  const text = visibleLines
    .map((line) => line.replace(CONTROL_SEQUENCE_PATTERN, "").trimEnd())
    .join("\n")
    .replace(/\n+$/u, "");
  return captureFrom(text, hyperlinks);
}
