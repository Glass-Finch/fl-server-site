/**
 * Format utilities tests
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { formatRelativeTime, formatFullTimestamp } from "./format";

describe("formatRelativeTime", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2024-06-15T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("formats seconds ago", () => {
    const date = new Date("2024-06-15T11:59:30Z"); // 30 seconds ago
    expect(formatRelativeTime(date)).toBe("30s ago");
  });

  it("formats minutes ago", () => {
    const date = new Date("2024-06-15T11:45:00Z"); // 15 minutes ago
    expect(formatRelativeTime(date)).toBe("15m ago");
  });

  it("formats hours ago", () => {
    const date = new Date("2024-06-15T09:00:00Z"); // 3 hours ago
    expect(formatRelativeTime(date)).toBe("3h ago");
  });

  it("formats days ago", () => {
    const date = new Date("2024-06-12T12:00:00Z"); // 3 days ago
    expect(formatRelativeTime(date)).toBe("3d ago");
  });

  it("formats weeks ago", () => {
    const date = new Date("2024-06-01T12:00:00Z"); // 2 weeks ago
    expect(formatRelativeTime(date)).toBe("2w ago");
  });

  it("formats months ago", () => {
    const date = new Date("2024-04-15T12:00:00Z"); // ~2 months ago
    expect(formatRelativeTime(date)).toBe("2mo ago");
  });

  it("accepts string dates", () => {
    expect(formatRelativeTime("2024-06-15T11:59:30Z")).toBe("30s ago");
  });

  it("handles edge case: exactly 60 seconds shows 1m", () => {
    const date = new Date("2024-06-15T11:59:00Z"); // exactly 60 seconds ago
    expect(formatRelativeTime(date)).toBe("1m ago");
  });

  it("handles edge case: exactly 60 minutes shows 1h", () => {
    const date = new Date("2024-06-15T11:00:00Z"); // exactly 60 minutes ago
    expect(formatRelativeTime(date)).toBe("1h ago");
  });

  it("handles edge case: exactly 24 hours shows 1d", () => {
    const date = new Date("2024-06-14T12:00:00Z"); // exactly 24 hours ago
    expect(formatRelativeTime(date)).toBe("1d ago");
  });

  it("handles edge case: exactly 7 days shows 1w", () => {
    const date = new Date("2024-06-08T12:00:00Z"); // exactly 7 days ago
    expect(formatRelativeTime(date)).toBe("1w ago");
  });
});

describe("formatFullTimestamp", () => {
  it("formats date with PT timezone", () => {
    const date = new Date("2024-06-15T19:30:00Z"); // 12:30 PM PT
    const result = formatFullTimestamp(date);
    // Format: "Jun 15, 2024, 12:30 PM PT"
    expect(result).toMatch(/^[A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2} [AP]M PT$/);
    expect(result).toBe("Jun 15, 2024, 12:30 PM PT");
  });

  it("accepts string dates", () => {
    const result = formatFullTimestamp("2024-06-15T19:30:00Z");
    expect(result).toMatch(/^[A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2} [AP]M PT$/);
  });

  it("includes time with AM/PM", () => {
    const morning = new Date("2024-06-15T15:00:00Z"); // 8:00 AM PT
    const evening = new Date("2024-06-15T23:00:00Z"); // 4:00 PM PT

    expect(formatFullTimestamp(morning)).toBe("Jun 15, 2024, 8:00 AM PT");
    expect(formatFullTimestamp(evening)).toBe("Jun 15, 2024, 4:00 PM PT");
  });
});
