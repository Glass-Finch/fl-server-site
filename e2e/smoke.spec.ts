import { test, expect, ConsoleMessage } from "@playwright/test";

test.describe("Smoke Tests", () => {
  test("dashboard loads without console errors", async ({ page }) => {
    const consoleErrors: string[] = [];

    page.on("console", (msg: ConsoleMessage) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // Specific assertion: no console errors at all
    // If Spotify SDK errors appear, we fix the code, not filter the test
    expect(consoleErrors).toEqual([]);
  });

  test("favicon loads with correct content-type", async ({ request }) => {
    const response = await request.get("/icon");

    // Specific assertions
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("image/png");
  });

  test("health endpoint returns status ok", async ({ request }) => {
    const response = await request.get("/api/health");
    const json = await response.json();

    // Specific assertions per CLAUDE.md testing standards
    expect(response.status()).toBe(200);
    expect(json.status).toBe("ok");
    expect(typeof json.timestamp).toBe("string");
  });

  test("dashboard title is correct", async ({ page }) => {
    await page.goto("/");

    // Specific title check
    await expect(page).toHaveTitle("AUDIO_QUEENDOM | Domain Roulette Control Plane");
  });
});
