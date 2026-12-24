/**
 * ReconnectForm Component Tests (Issue #218, #222)
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import ReconnectForm from "./ReconnectForm";

const AUTHORIZE_URL = "https://accounts.spotify.com/authorize?client_id=abc";
const mockFetch = vi.fn();

function respond(status: number, body: unknown): void {
  mockFetch.mockResolvedValueOnce({
    ok: status >= 200 && status < 300,
    json: () => Promise.resolve(body),
  });
}

function pasteAndSave(text: string): void {
  fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button"));
}

beforeEach(() => {
  mockFetch.mockReset();
  vi.stubGlobal("fetch", mockFetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ReconnectForm", () => {
  it("links the approve button to the Spotify approval address", () => {
    render(<ReconnectForm authorizeUrl={AUTHORIZE_URL} />);

    expect(screen.getByRole("link", { name: "1. Approve on Spotify" })).toHaveAttribute(
      "href",
      AUTHORIZE_URL
    );
  });

  it("says so when the client id is not configured", () => {
    render(<ReconnectForm authorizeUrl={null} />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "SPOTIFY_CLIENT_ID is not set on this deployment."
    );
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("keeps save disabled until something is pasted", () => {
    render(<ReconnectForm authorizeUrl={AUTHORIZE_URL} />);

    expect(screen.getByRole("button")).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "code" } });
    expect(screen.getByRole("button")).toBeEnabled();
  });

  it("posts what was pasted and shows the connected account", async () => {
    respond(200, { ok: true, account: "King Maki" });
    render(<ReconnectForm authorizeUrl={AUTHORIZE_URL} />);

    pasteAndSave("https://httpbin.org/anything?code=abc123");

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Connected as King Maki. The next sync will use it."
      )
    );
    expect(mockFetch).toHaveBeenCalledWith("/api/spotify-reconnect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pasted: "https://httpbin.org/anything?code=abc123" }),
    });
    expect(screen.getByRole("textbox")).toHaveValue("");
  });

  it("shows the warning beside a saved connection", async () => {
    respond(200, {
      ok: true,
      account: "King Maki",
      warning: "Spotify would not show the playlist.",
    });
    render(<ReconnectForm authorizeUrl={AUTHORIZE_URL} />);

    pasteAndSave("abc123");

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Spotify would not show the playlist.")
    );
    expect(screen.getByRole("status")).toHaveTextContent("Connected as King Maki.");
  });

  it("shows the server's reason when the save is refused", async () => {
    respond(403, { error: "That Spotify account does not own the playlist this site follows." });
    render(<ReconnectForm authorizeUrl={AUTHORIZE_URL} />);

    pasteAndSave("abc123");

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "That Spotify account does not own the playlist this site follows."
      )
    );
  });

  it("shows a retry message when the server cannot be reached", async () => {
    mockFetch.mockRejectedValueOnce(new Error("offline"));
    render(<ReconnectForm authorizeUrl={AUTHORIZE_URL} />);

    pasteAndSave("abc123");

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Could not reach the server. Try again.")
    );
  });
});
