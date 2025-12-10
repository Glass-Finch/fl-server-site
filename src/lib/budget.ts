/**
 * Budget Enforcement
 *
 * Required env vars:
 * - MAX_COST_PER_DOMAIN_USD (default: 5)
 * - MAX_DAILY_SPEND_USD (default: 20)
 * - MAX_DAILY_DOMAINS (default: 10)
 */

import { getTodaySpend, incrementDailySpend, DailySpend } from "./supabase";

export interface BudgetLimits {
  maxCostPerDomain: number;
  maxDailySpend: number;
  maxDailyDomains: number;
}

export interface BudgetStatus {
  limits: BudgetLimits;
  today: DailySpend;
  canRegister: boolean;
  remainingBudget: number;
  remainingDomains: number;
}

/**
 * Get budget limits from environment variables
 */
export function getBudgetLimits(): BudgetLimits {
  return {
    maxCostPerDomain: parseFloat(process.env.MAX_COST_PER_DOMAIN_USD || "5"),
    maxDailySpend: parseFloat(process.env.MAX_DAILY_SPEND_USD || "20"),
    maxDailyDomains: parseInt(process.env.MAX_DAILY_DOMAINS || "10", 10),
  };
}

/**
 * Check if we're within budget to register another domain
 */
export async function checkBudget(): Promise<BudgetStatus> {
  const limits = getBudgetLimits();
  const today = await getTodaySpend();

  const remainingBudget = limits.maxDailySpend - today.total_cost_usd;
  const remainingDomains = limits.maxDailyDomains - today.domain_count;

  const canRegister = remainingBudget > 0 && remainingDomains > 0;

  return {
    limits,
    today,
    canRegister,
    remainingBudget,
    remainingDomains,
  };
}

/**
 * Check if a specific domain price is within budget
 */
export async function canAffordDomain(price: number): Promise<boolean> {
  const status = await checkBudget();

  if (!status.canRegister) {
    return false;
  }

  if (price > status.limits.maxCostPerDomain) {
    return false;
  }

  if (price > status.remainingBudget) {
    return false;
  }

  return true;
}

/**
 * Record a domain registration cost
 */
export async function recordDomainCost(cost: number): Promise<void> {
  await incrementDailySpend(cost);
}

/**
 * Check if DRY_RUN mode is enabled
 */
export function isDryRun(): boolean {
  return process.env.DRY_RUN === "true";
}
