import { describe, expect, it } from "vite-plus/test";

import { captureFromRawOutput, resolveTerminalCapture } from "./terminalCapture";

const AUTH_URL = `https://github.com/login/oauth/authorize?client_id=${"a".repeat(40)}&scope=repo&state=${"b".repeat(30)}`;

function hardWrap(text: string, cols: number): string {
  return text
    .split("\n")
    .flatMap((line) => line.match(new RegExp(`.{1,${cols}}`, "gu")) ?? [""])
    .join("\n");
}

describe("resolveTerminalCapture", () => {
  it("keeps a URL wrapped across several rows whole when native sends logical lines", () => {
    const logical = `! First copy your one-time code: ABCD-1234\nOpen ${AUTH_URL} in your browser`;
    const rows = hardWrap(logical, 40);
    expect(rows.split("\n").length).toBeGreaterThan(4);

    const capture = resolveTerminalCapture({ text: rows, unwrappedText: logical, hyperlinks: [] });

    expect(capture).toEqual({ text: logical, links: [AUTH_URL] });
  });

  it("falls back to row text from native builds that predate logical lines", () => {
    const capture = resolveTerminalCapture({ text: "Local: http://localhost:3000/\n$ " });

    expect(capture).toEqual({
      text: "Local: http://localhost:3000/\n$ ",
      links: ["http://localhost:3000/"],
    });
  });

  it("adds web OSC 8 targets once and drops every other scheme", () => {
    const capture = resolveTerminalCapture({
      text: "PR #12 https://github.com/acme/app/pull/12",
      hyperlinks: [
        "https://github.com/acme/app/pull/12",
        "https://github.com/acme/app/actions/runs/7",
        "file:///etc/passwd",
        "javascript:alert(1)",
        "t3code://thread/1",
        "mailto:a@b.c",
      ],
    });

    expect(capture.links).toEqual([
      "https://github.com/acme/app/pull/12",
      "https://github.com/acme/app/actions/runs/7",
    ]);
  });

  it("drops links that hide characters or have no host", () => {
    const capture = resolveTerminalCapture({
      text: "fake https://evil.example/\u202egnp.exe and https://ok.example/a\u200bb",
      hyperlinks: [
        "https://x.example/ a b",
        "http://",
        "https://user@/path",
        "https://bell.example/\u0007",
        "https://fine.example/docs",
      ],
    });

    expect(capture.links).toEqual(["https://fine.example/docs"]);
  });

  it("trims sentence punctuation and brackets around a URL", () => {
    const capture = resolveTerminalCapture({
      text: "Docs (see https://example.com/docs/a_(b).) and https://example.com/x.",
    });

    expect(capture.links).toEqual(["https://example.com/docs/a_(b)", "https://example.com/x"]);
  });
});

describe("captureFromRawOutput", () => {
  it("strips escape sequences and keeps OSC 8 targets the text does not show", () => {
    const raw =
      "\u001b[1;32m✓\u001b[0m Created \u001b]8;;https://github.com/acme/app/pull/3\u0007pull request #3\u001b]8;;\u0007\r\n" +
      "progress 10%\rprogress 100%\r\n$ ";

    expect(captureFromRawOutput(raw)).toEqual({
      text: "✓ Created pull request #3\nprogress 100%\n$",
      links: ["https://github.com/acme/app/pull/3"],
    });
  });

  it("keeps only the last frame of a redrawn line and the links still on screen", () => {
    const raw =
      "Downloading 50%\rDownloading 100%\r\n" +
      "\u001b]8;;https://old.example/\u0007old\u001b]8;;\u0007\rsee \u001b]8;;https://new.example/\u0007new\u001b]8;;\u0007\r\r\n$ ";

    expect(captureFromRawOutput(raw)).toEqual({
      text: "Downloading 100%\nsee new\n$",
      links: ["https://new.example/"],
    });
  });

  it("leaves no debris from charset, keypad or device-control sequences", () => {
    const raw =
      "\u001b(B\u001b[mhello\u001b=\u001b>\n" +
      "\u001bP+q544e\u001b\\done\u001b7 \u001b8\u001b)0ok\u001b_apc\u001b\\";

    expect(captureFromRawOutput(raw).text).toBe("hello\ndone ok");
  });

  it("keeps only the most recent lines", () => {
    const raw = Array.from({ length: 300 }, (_, index) => `line ${index}`).join("\n");
    const lines = captureFromRawOutput(raw).text.split("\n");

    expect(lines).toHaveLength(200);
    expect(lines[0]).toBe("line 100");
  });
});
