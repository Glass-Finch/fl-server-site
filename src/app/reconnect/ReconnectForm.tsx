"use client";

import { useState, type FormEvent } from "react";

interface Props {
  authorizeUrl: string | null;
}

type Result =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "done"; account: string; warning?: string }
  | { kind: "error"; message: string };

export default function ReconnectForm({ authorizeUrl }: Props) {
  const [pasted, setPasted] = useState("");
  const [result, setResult] = useState<Result>({ kind: "idle" });

  async function save(): Promise<void> {
    setResult({ kind: "saving" });
    try {
      const response = await fetch("/api/spotify-reconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pasted }),
      });
      const body = (await response.json()) as {
        account?: string;
        warning?: string;
        error?: string;
      };
      if (response.ok && body.account) {
        setPasted("");
        setResult({ kind: "done", account: body.account, warning: body.warning });
      } else {
        setResult({ kind: "error", message: body.error ?? "Reconnect failed" });
      }
    } catch {
      setResult({ kind: "error", message: "Could not reach the server. Try again." });
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void save();
  }

  return (
    <main className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)] px-4 py-10">
      <div className="mx-auto flex max-w-md flex-col gap-6">
        <h1 className="font-mono text-sm uppercase tracking-wider text-[var(--text-copper)]">
          Reconnect Spotify
        </h1>

        {authorizeUrl ? (
          <a
            href={authorizeUrl}
            target="_blank"
            rel="noreferrer"
            className="block rounded border border-[var(--copper)] bg-[var(--bg-elevated)] px-4 py-4 text-center font-mono text-sm text-[var(--text-copper)]"
          >
            1. Approve on Spotify
          </a>
        ) : (
          <p role="alert" className="font-mono text-sm text-[var(--status-failed)]">
            SPOTIFY_CLIENT_ID is not set on this deployment.
          </p>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <label htmlFor="pasted" className="font-mono text-sm">
            2. Copy the top of the page Spotify sends you to, down past the long code, and paste it
            here
          </label>
          <textarea
            id="pasted"
            value={pasted}
            onChange={(event) => setPasted(event.target.value)}
            rows={5}
            required
            autoComplete="off"
            spellCheck={false}
            className="rounded border border-[var(--copper-border)] bg-[var(--bg-panel)] p-3 font-mono text-base"
          />
          <button
            type="submit"
            disabled={result.kind === "saving" || pasted.trim() === ""}
            className="rounded bg-[var(--copper)] px-4 py-4 font-mono text-sm text-[var(--bg-primary)] disabled:opacity-50"
          >
            {result.kind === "saving" ? "Saving" : "3. Save the new connection"}
          </button>
        </form>

        {result.kind === "done" && (
          <p role="status" className="font-mono text-sm text-[var(--status-live)]">
            Connected as {result.account}. The next sync will use it.
          </p>
        )}
        {result.kind === "done" && result.warning && (
          <p role="alert" className="font-mono text-sm text-[var(--status-propagating)]">
            {result.warning}
          </p>
        )}
        {result.kind === "error" && (
          <p role="alert" className="font-mono text-sm text-[var(--status-failed)]">
            {result.message}
          </p>
        )}
      </div>
    </main>
  );
}
