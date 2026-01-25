/**
 * Notifications Tests
 *
 * Tests email notifications via Resend API.
 * All Resend API calls are mocked (write operation).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { isNotificationsEnabled, notifyDomainDeployed, notifyOutOfFunds } from "./notifications";

// Mock global fetch
const mockFetch = vi.fn();
global.fetch = mockFetch;

describe("notifications", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    // Clear the in-memory cooldowns by resetting module state
    vi.resetModules();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("isNotificationsEnabled", () => {
    it("returns false when RESEND_API_KEY is missing", () => {
      vi.stubEnv("RESEND_API_KEY", "");
      vi.stubEnv("NOTIFICATION_EMAIL", "test@example.com");

      expect(isNotificationsEnabled()).toBe(false);
    });

    it("returns false when NOTIFICATION_EMAIL is missing", () => {
      vi.stubEnv("RESEND_API_KEY", "re_test_key");
      vi.stubEnv("NOTIFICATION_EMAIL", "");

      expect(isNotificationsEnabled()).toBe(false);
    });

    it("returns false when both are missing", () => {
      vi.stubEnv("RESEND_API_KEY", "");
      vi.stubEnv("NOTIFICATION_EMAIL", "");

      expect(isNotificationsEnabled()).toBe(false);
    });

    it("returns true when both are configured", () => {
      vi.stubEnv("RESEND_API_KEY", "re_test_key");
      vi.stubEnv("NOTIFICATION_EMAIL", "test@example.com");

      expect(isNotificationsEnabled()).toBe(true);
    });
  });

  describe("notifyDomainDeployed", () => {
    beforeEach(() => {
      vi.stubEnv("RESEND_API_KEY", "re_test_key");
      vi.stubEnv("NOTIFICATION_EMAIL", "test@example.com");
    });

    it("sends email with correct subject and content", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: "email-123" }),
      });

      await notifyDomainDeployed("test.online", "Test Track", 2.99);

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledWith(
        "https://api.resend.com/emails",
        expect.objectContaining({
          method: "POST",
          headers: {
            Authorization: "Bearer re_test_key",
            "Content-Type": "application/json",
          },
        })
      );

      const callBody = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(callBody.subject).toBe("Domain Deployed: test.online");
      expect(callBody.to).toBe("test@example.com");
      expect(callBody.html).toContain("test.online");
      expect(callBody.html).toContain("Test Track");
      expect(callBody.html).toContain("$2.99");
    });

    it("does not send email when notifications are disabled", async () => {
      vi.stubEnv("RESEND_API_KEY", "");

      await notifyDomainDeployed("test.online", "Test Track", 2.99);

      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("handles Resend API error gracefully", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 403,
        text: async () => "Invalid API key",
      });

      // Should not throw
      await expect(
        notifyDomainDeployed("test.online", "Test Track", 2.99)
      ).resolves.toBeUndefined();
    });

    it("handles network error gracefully", async () => {
      mockFetch.mockRejectedValueOnce(new Error("Network error"));

      // Should not throw
      await expect(
        notifyDomainDeployed("test.online", "Test Track", 2.99)
      ).resolves.toBeUndefined();
    });

    it("uses custom from email when configured", async () => {
      vi.stubEnv("NOTIFICATION_FROM_EMAIL", "Custom <custom@example.com>");
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: "email-123" }),
      });

      // Re-import to pick up new env var
      const { notifyDomainDeployed: notify } = await import("./notifications");
      await notify("test.online", "Test Track", 2.99);

      const callBody = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(callBody.from).toBe("Custom <custom@example.com>");
    });

    it("rate limits duplicate notifications for same domain", async () => {
      // Reset modules to get fresh cooldowns Map
      vi.resetModules();
      vi.useFakeTimers();
      mockFetch.mockReset();
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ id: "email-123" }),
      });

      // Re-import to get fresh module state with fake timers
      const { notifyDomainDeployed: notify } = await import("./notifications");

      // First call should send
      await notify("ratelimit-test.online", "Test Track", 2.99);
      expect(mockFetch).toHaveBeenCalledTimes(1);

      // Second call within 1 hour should be rate limited
      vi.advanceTimersByTime(30 * 60 * 1000); // 30 minutes
      await notify("ratelimit-test.online", "Test Track", 2.99);
      expect(mockFetch).toHaveBeenCalledTimes(1); // Still 1

      // After 1 hour, should send again
      vi.advanceTimersByTime(31 * 60 * 1000); // 31 more minutes = 61 total
      await notify("ratelimit-test.online", "Test Track", 2.99);
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it("allows notifications for different domains", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ id: "email-123" }),
      });

      // Re-import to get fresh module state
      const { notifyDomainDeployed: notify } = await import("./notifications");

      await notify("domain1.online", "Track 1", 2.99);
      await notify("domain2.online", "Track 2", 3.99);

      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });

  describe("notifyLowFunds", () => {
    beforeEach(() => {
      vi.stubEnv("RESEND_API_KEY", "re_test_key");
      vi.stubEnv("NOTIFICATION_EMAIL", "test@example.com");
      vi.stubEnv("LOW_FUNDS_THRESHOLD_USD", "10");
    });

    it("sends email when balance is below threshold", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: "email-123" }),
      });

      // Re-import to pick up threshold
      const { notifyLowFunds: notify } = await import("./notifications");
      await notify(5); // Below threshold of 10

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const callBody = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(callBody.subject).toBe("Low Funds Warning: $5.00 remaining");
      expect(callBody.html).toContain("$5.00");
      expect(callBody.html).toContain("$10.00"); // threshold
    });

    it("does not send email when balance is above threshold", async () => {
      // Re-import to pick up threshold
      const { notifyLowFunds: notify } = await import("./notifications");
      await notify(15); // Above threshold of 10

      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("does not send email when balance equals threshold", async () => {
      // Re-import to pick up threshold
      const { notifyLowFunds: notify } = await import("./notifications");
      await notify(10); // Equal to threshold

      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("uses default threshold of 5 when not configured", async () => {
      vi.stubEnv("LOW_FUNDS_THRESHOLD_USD", "");
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: "email-123" }),
      });

      // Re-import to pick up default threshold
      const { notifyLowFunds: notify } = await import("./notifications");
      await notify(4); // Below default threshold of 5

      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it("rate limits to once per day", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2025-01-15T10:00:00Z"));
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ id: "email-123" }),
      });

      // Re-import to get fresh module state
      const { notifyLowFunds: notify } = await import("./notifications");

      // First call should send
      await notify(3);
      expect(mockFetch).toHaveBeenCalledTimes(1);

      // Second call same day should be rate limited
      vi.advanceTimersByTime(6 * 60 * 60 * 1000); // 6 hours
      await notify(3);
      expect(mockFetch).toHaveBeenCalledTimes(1); // Still 1

      // After 24 hours, should send again
      vi.advanceTimersByTime(18 * 60 * 60 * 1000); // 18 more hours = 24 total
      await notify(3);
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });

  describe("notifyOutOfFunds", () => {
    beforeEach(() => {
      vi.stubEnv("RESEND_API_KEY", "re_test_key");
      vi.stubEnv("NOTIFICATION_EMAIL", "test@example.com");
    });

    it("sends email with correct subject and content", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: "email-123" }),
      });

      // Re-import to get fresh module state
      const { notifyOutOfFunds: notify } = await import("./notifications");
      await notify(0.5);

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const callBody = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(callBody.subject).toBe("OUT OF FUNDS: Domain registrations paused");
      expect(callBody.html).toContain("$0.50");
      expect(callBody.html).toContain("color: red");
    });

    it("rate limits to once per day", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2025-01-15T10:00:00Z"));
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ id: "email-123" }),
      });

      // Re-import to get fresh module state
      const { notifyOutOfFunds: notify } = await import("./notifications");

      // First call should send
      await notify(0.5);
      expect(mockFetch).toHaveBeenCalledTimes(1);

      // Second call same day should be rate limited
      vi.advanceTimersByTime(12 * 60 * 60 * 1000); // 12 hours
      await notify(0.25);
      expect(mockFetch).toHaveBeenCalledTimes(1); // Still 1
    });

    it("does not send when notifications are disabled", async () => {
      vi.stubEnv("RESEND_API_KEY", "");

      await notifyOutOfFunds(0.5);

      expect(mockFetch).not.toHaveBeenCalled();
    });
  });
});
