/**
 * Budget Enforcement Tests
 *
 * Tests budget limits, spending checks, and DRY_RUN mode.
 * Supabase calls (getTodaySpend, incrementDailySpend) are mocked.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock the supabase module BEFORE importing budget
vi.mock("./supabase", () => ({
  getTodaySpend: vi.fn(),
  incrementDailySpend: vi.fn(),
}));

// Import after mocking
import {
  getBudgetLimits,
  checkBudget,
  canAffordDomain,
  recordDomainCost,
  isDryRun,
} from "./budget";
import { getTodaySpend, incrementDailySpend } from "./supabase";

// Type the mocked functions
const mockGetTodaySpend = vi.mocked(getTodaySpend);
const mockIncrementDailySpend = vi.mocked(incrementDailySpend);

describe("budget", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  describe("getBudgetLimits", () => {
    it("returns default limits when env vars not set", () => {
      // Setup file sets these defaults, but let's test explicit clearing
      vi.stubEnv("MAX_COST_PER_DOMAIN_USD", "");
      vi.stubEnv("MAX_DAILY_SPEND_USD", "");
      vi.stubEnv("MAX_DAILY_DOMAINS", "");

      const limits = getBudgetLimits();

      // Empty string with parseFloat returns NaN, so defaults from || are used
      expect(limits.maxCostPerDomain).toBe(5);
      expect(limits.maxDailySpend).toBe(20);
      expect(limits.maxDailyDomains).toBe(10);
    });

    it("uses env var values when set", () => {
      vi.stubEnv("MAX_COST_PER_DOMAIN_USD", "3.50");
      vi.stubEnv("MAX_DAILY_SPEND_USD", "15.00");
      vi.stubEnv("MAX_DAILY_DOMAINS", "5");

      const limits = getBudgetLimits();

      expect(limits.maxCostPerDomain).toBe(3.5);
      expect(limits.maxDailySpend).toBe(15);
      expect(limits.maxDailyDomains).toBe(5);
    });

    it("handles decimal values correctly", () => {
      vi.stubEnv("MAX_COST_PER_DOMAIN_USD", "2.99");
      vi.stubEnv("MAX_DAILY_SPEND_USD", "9.99");

      const limits = getBudgetLimits();

      expect(limits.maxCostPerDomain).toBe(2.99);
      expect(limits.maxDailySpend).toBe(9.99);
    });
  });

  describe("isDryRun", () => {
    it("returns true when DRY_RUN is 'true'", () => {
      vi.stubEnv("DRY_RUN", "true");
      expect(isDryRun()).toBe(true);
    });

    it("returns false when DRY_RUN is 'false'", () => {
      vi.stubEnv("DRY_RUN", "false");
      expect(isDryRun()).toBe(false);
    });

    it("returns false when DRY_RUN is not set", () => {
      vi.stubEnv("DRY_RUN", "");
      expect(isDryRun()).toBe(false);
    });

    it("returns false for any value other than 'true'", () => {
      vi.stubEnv("DRY_RUN", "yes");
      expect(isDryRun()).toBe(false);

      vi.stubEnv("DRY_RUN", "1");
      expect(isDryRun()).toBe(false);

      vi.stubEnv("DRY_RUN", "TRUE");
      expect(isDryRun()).toBe(false);
    });
  });

  describe("checkBudget", () => {
    beforeEach(() => {
      // Set known budget limits
      vi.stubEnv("MAX_COST_PER_DOMAIN_USD", "5");
      vi.stubEnv("MAX_DAILY_SPEND_USD", "20");
      vi.stubEnv("MAX_DAILY_DOMAINS", "10");
    });

    it("returns canRegister=true when under budget", async () => {
      mockGetTodaySpend.mockResolvedValue({
        date: "2025-12-10",
        total_cost_usd: 5,
        domain_count: 2,
      });

      const status = await checkBudget();

      expect(status.canRegister).toBe(true);
      expect(status.remainingBudget).toBe(15); // 20 - 5
      expect(status.remainingDomains).toBe(8); // 10 - 2
    });

    it("returns canRegister=false when daily spend limit reached", async () => {
      mockGetTodaySpend.mockResolvedValue({
        date: "2025-12-10",
        total_cost_usd: 20, // At limit
        domain_count: 4,
      });

      const status = await checkBudget();

      expect(status.canRegister).toBe(false);
      expect(status.remainingBudget).toBe(0);
    });

    it("returns canRegister=false when daily domain limit reached", async () => {
      mockGetTodaySpend.mockResolvedValue({
        date: "2025-12-10",
        total_cost_usd: 5,
        domain_count: 10, // At limit
      });

      const status = await checkBudget();

      expect(status.canRegister).toBe(false);
      expect(status.remainingDomains).toBe(0);
    });

    it("returns canRegister=false when over budget", async () => {
      mockGetTodaySpend.mockResolvedValue({
        date: "2025-12-10",
        total_cost_usd: 25, // Over limit
        domain_count: 12, // Over limit
      });

      const status = await checkBudget();

      expect(status.canRegister).toBe(false);
      expect(status.remainingBudget).toBe(-5);
      expect(status.remainingDomains).toBe(-2);
    });

    it("returns canRegister=true when no domains registered today", async () => {
      mockGetTodaySpend.mockResolvedValue({
        date: "2025-12-10",
        total_cost_usd: 0,
        domain_count: 0,
      });

      const status = await checkBudget();

      expect(status.canRegister).toBe(true);
      expect(status.remainingBudget).toBe(20);
      expect(status.remainingDomains).toBe(10);
    });

    it("includes today spend data in response", async () => {
      const today = {
        date: "2025-12-10",
        total_cost_usd: 7.5,
        domain_count: 3,
      };
      mockGetTodaySpend.mockResolvedValue(today);

      const status = await checkBudget();

      expect(status.today).toEqual(today);
    });
  });

  describe("canAffordDomain", () => {
    beforeEach(() => {
      vi.stubEnv("MAX_COST_PER_DOMAIN_USD", "5");
      vi.stubEnv("MAX_DAILY_SPEND_USD", "20");
      vi.stubEnv("MAX_DAILY_DOMAINS", "10");
    });

    it("returns true for affordable domain under all limits", async () => {
      mockGetTodaySpend.mockResolvedValue({
        date: "2025-12-10",
        total_cost_usd: 0,
        domain_count: 0,
      });

      const affordable = await canAffordDomain(2.99);
      expect(affordable).toBe(true);
    });

    it("returns false when price exceeds per-domain limit", async () => {
      mockGetTodaySpend.mockResolvedValue({
        date: "2025-12-10",
        total_cost_usd: 0,
        domain_count: 0,
      });

      // Domain costs $7, but max per domain is $5
      const affordable = await canAffordDomain(7);
      expect(affordable).toBe(false);
    });

    it("returns false when price exceeds remaining budget", async () => {
      mockGetTodaySpend.mockResolvedValue({
        date: "2025-12-10",
        total_cost_usd: 18, // Only $2 remaining
        domain_count: 5,
      });

      // Domain costs $3, but only $2 remaining
      const affordable = await canAffordDomain(3);
      expect(affordable).toBe(false);
    });

    it("returns false when daily domain limit reached", async () => {
      mockGetTodaySpend.mockResolvedValue({
        date: "2025-12-10",
        total_cost_usd: 5,
        domain_count: 10, // At domain limit
      });

      // Even cheap domains rejected when at domain limit
      const affordable = await canAffordDomain(1);
      expect(affordable).toBe(false);
    });

    it("returns true when price equals per-domain limit", async () => {
      mockGetTodaySpend.mockResolvedValue({
        date: "2025-12-10",
        total_cost_usd: 0,
        domain_count: 0,
      });

      // Domain costs exactly $5, which is the per-domain limit
      const affordable = await canAffordDomain(5);
      expect(affordable).toBe(true);
    });

    it("returns true when price equals remaining budget", async () => {
      mockGetTodaySpend.mockResolvedValue({
        date: "2025-12-10",
        total_cost_usd: 17, // $3 remaining
        domain_count: 5,
      });

      // Domain costs exactly $3, remaining budget is $3
      const affordable = await canAffordDomain(3);
      expect(affordable).toBe(true);
    });

    it("returns false when budget is exactly zero", async () => {
      mockGetTodaySpend.mockResolvedValue({
        date: "2025-12-10",
        total_cost_usd: 20, // Exactly at limit
        domain_count: 5,
      });

      // Even $0 domain rejected when budget is 0 (canRegister = remaining > 0)
      const affordable = await canAffordDomain(0);
      expect(affordable).toBe(false);
    });
  });

  describe("recordDomainCost", () => {
    it("calls incrementDailySpend with cost", async () => {
      mockIncrementDailySpend.mockResolvedValue(undefined);

      await recordDomainCost(2.99);

      expect(mockIncrementDailySpend).toHaveBeenCalledWith(2.99);
      expect(mockIncrementDailySpend).toHaveBeenCalledTimes(1);
    });

    it("propagates errors from incrementDailySpend", async () => {
      mockIncrementDailySpend.mockRejectedValue(new Error("DB error"));

      await expect(recordDomainCost(2.99)).rejects.toThrow("DB error");
    });
  });
});
