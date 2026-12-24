import { describe, it, expect } from "vitest";
import {
  buildAuthorizeUrl,
  extractAuthCode,
  SPOTIFY_RECONNECT_REDIRECT_URI,
} from "./spotify-reconnect";

const CODE = "AQDIHnxN_abc-123_defGHI456jklMNO789";

describe("extractAuthCode", () => {
  it("returns a bare code, trimmed", () => {
    expect(extractAuthCode(`  ${CODE}\n`)).toBe(CODE);
  });

  it("reads the code out of the redirect address", () => {
    expect(extractAuthCode(`https://httpbin.org/anything?code=${CODE}&state=x`)).toBe(CODE);
  });

  it("reads the code out of the whole pasted page", () => {
    const page = `{\n  "args": {\n    "code": "${CODE}"\n  },\n  "method": "GET"\n}`;
    expect(extractAuthCode(page)).toBe(CODE);
  });

  it("reads the code out of a paste that stops partway down the page", () => {
    const top = `{\n  "args": {\n    "code": "${CODE}"\n  },\n  "headers": {\n    "Accept": "text/html`;
    expect(extractAuthCode(top)).toBe(CODE);
  });

  it("reads the code when the paste stops right after it, before the closing quote", () => {
    expect(extractAuthCode(`{\n  "args": {\n    "code": "${CODE}`)).toBe(CODE);
  });

  it("returns null when the paste stops before the code starts", () => {
    expect(extractAuthCode('{\n  "args": {\n    "code": "AQB')).toBeNull();
  });

  it("returns null for text with no code in it", () => {
    expect(extractAuthCode("access was denied by the user")).toBeNull();
  });

  it("returns null for a string too short to be a code", () => {
    expect(extractAuthCode("abc123")).toBeNull();
  });

  it("returns null for empty input", () => {
    expect(extractAuthCode("   ")).toBeNull();
  });
});

describe("buildAuthorizeUrl", () => {
  it("builds the approval link with the client id, redirect and scopes", () => {
    const url = new URL(buildAuthorizeUrl("client-123"));

    expect(url.origin + url.pathname).toBe("https://accounts.spotify.com/authorize");
    expect(url.searchParams.get("client_id")).toBe("client-123");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("redirect_uri")).toBe(SPOTIFY_RECONNECT_REDIRECT_URI);
    expect(url.searchParams.get("scope")).toBe(
      "streaming user-read-playback-state user-modify-playback-state user-read-currently-playing playlist-read-private"
    );
  });
});
