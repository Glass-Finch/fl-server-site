/**
 * Email Notifications via Resend
 *
 * Required env vars:
 * - RESEND_API_KEY
 * - NOTIFICATION_EMAIL (recipient)
 * - LOW_FUNDS_THRESHOLD_USD (default: 5)
 *
 * Notification types:
 * 1. Domain deployed successfully (full pipeline complete)
 * 2. Low funds warning (configurable threshold)
 * 3. Out of funds alert (balance < $1)
 */

const RESEND_API_URL = "https://api.resend.com/emails";

// Rate limiting: max 1 notification per type per hour (in-memory, resets on deploy)
const notificationCooldowns = new Map<string, number>();
const COOLDOWN_DOMAIN_MS = 60 * 60 * 1000; // 1 hour for domain notifications
const COOLDOWN_FUNDS_MS = 24 * 60 * 60 * 1000; // 24 hours for funds notifications

export type NotificationType = "domain_deployed" | "low_funds" | "out_of_funds";

interface NotificationConfig {
  apiKey: string;
  toEmail: string;
  fromEmail: string;
  lowFundsThreshold: number;
}

function getConfig(): NotificationConfig | null {
  const apiKey = process.env.RESEND_API_KEY;
  const toEmail = process.env.NOTIFICATION_EMAIL;

  if (!apiKey || !toEmail) {
    return null;
  }

  return {
    apiKey,
    toEmail,
    fromEmail: process.env.NOTIFICATION_FROM_EMAIL || "Audio Queendom <noreply@audioqueendom.com>",
    lowFundsThreshold: parseFloat(process.env.LOW_FUNDS_THRESHOLD_USD || "5"),
  };
}

/**
 * Check if notification is rate-limited
 */
function isRateLimited(type: NotificationType, identifier: string, cooldownMs: number): boolean {
  const key = `${type}:${identifier}`;
  const lastSent = notificationCooldowns.get(key);

  if (lastSent && Date.now() - lastSent < cooldownMs) {
    return true;
  }

  return false;
}

/**
 * Record that a notification was sent
 */
function recordNotification(type: NotificationType, identifier: string): void {
  const key = `${type}:${identifier}`;
  notificationCooldowns.set(key, Date.now());
}

/**
 * Send an email via Resend API
 */
async function sendEmail(
  subject: string,
  html: string
): Promise<{ success: boolean; error?: string }> {
  const config = getConfig();
  if (!config) {
    return { success: false, error: "Notifications not configured" };
  }

  try {
    const response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: config.fromEmail,
        to: config.toEmail,
        subject,
        html,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      return { success: false, error: `Resend API error ${response.status}: ${error}` };
    }

    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: message };
  }
}

/**
 * Notify when a domain is fully deployed (registered + Vercel verified + DNS set)
 */
export async function notifyDomainDeployed(
  domain: string,
  trackName: string,
  cost: number
): Promise<void> {
  if (!isNotificationsEnabled()) return;

  // Rate limit: max 1 per domain per hour
  if (isRateLimited("domain_deployed", domain, COOLDOWN_DOMAIN_MS)) {
    console.log(`Skipping domain_deployed notification for ${domain} (rate limited)`);
    return;
  }

  const subject = `Domain Deployed: ${domain}`;
  const html = `
    <h2>Domain Successfully Deployed</h2>
    <p><strong>Domain:</strong> <a href="https://${domain}">${domain}</a></p>
    <p><strong>Track:</strong> ${trackName}</p>
    <p><strong>Cost:</strong> $${cost.toFixed(2)}</p>
    <p><strong>Time:</strong> ${new Date().toISOString()}</p>
    <p>The domain is now live and serving traffic via Vercel.</p>
  `;

  const result = await sendEmail(subject, html);
  if (result.success) {
    recordNotification("domain_deployed", domain);
    console.log(`Sent domain_deployed notification for ${domain}`);
  } else {
    console.error(`Failed to send domain_deployed notification: ${result.error}`);
  }
}

/**
 * Notify when NameSilo account balance is low
 */
export async function notifyLowFunds(balance: number): Promise<void> {
  if (!isNotificationsEnabled()) return;

  const config = getConfig();
  if (!config) return;

  // Only notify if below threshold
  if (balance >= config.lowFundsThreshold) {
    return;
  }

  // Rate limit: max 1 per day
  const today = new Date().toISOString().split("T")[0];
  if (isRateLimited("low_funds", today, COOLDOWN_FUNDS_MS)) {
    console.log(`Skipping low_funds notification (rate limited)`);
    return;
  }

  const subject = `Low Funds Warning: $${balance.toFixed(2)} remaining`;
  const html = `
    <h2>Low Funds Warning</h2>
    <p><strong>Current Balance:</strong> $${balance.toFixed(2)}</p>
    <p><strong>Threshold:</strong> $${config.lowFundsThreshold.toFixed(2)}</p>
    <p><strong>Time:</strong> ${new Date().toISOString()}</p>
    <p>Please add funds to your NameSilo account to continue domain registrations.</p>
    <p><a href="https://www.namesilo.com/account_payment.php">Add Funds</a></p>
  `;

  const result = await sendEmail(subject, html);
  if (result.success) {
    recordNotification("low_funds", today);
    console.log(`Sent low_funds notification: $${balance}`);
  } else {
    console.error(`Failed to send low_funds notification: ${result.error}`);
  }
}

/**
 * Notify when NameSilo account is out of funds
 */
export async function notifyOutOfFunds(balance: number): Promise<void> {
  if (!isNotificationsEnabled()) return;

  // Rate limit: max 1 per day
  const today = new Date().toISOString().split("T")[0];
  if (isRateLimited("out_of_funds", today, COOLDOWN_FUNDS_MS)) {
    console.log(`Skipping out_of_funds notification (rate limited)`);
    return;
  }

  const subject = `OUT OF FUNDS: Domain registrations paused`;
  const html = `
    <h2>Out of Funds Alert</h2>
    <p><strong>Current Balance:</strong> $${balance.toFixed(2)}</p>
    <p><strong>Time:</strong> ${new Date().toISOString()}</p>
    <p><strong style="color: red;">Domain registrations are paused until funds are added.</strong></p>
    <p><a href="https://www.namesilo.com/account_payment.php">Add Funds Now</a></p>
  `;

  const result = await sendEmail(subject, html);
  if (result.success) {
    recordNotification("out_of_funds", today);
    console.log(`Sent out_of_funds notification: $${balance}`);
  } else {
    console.error(`Failed to send out_of_funds notification: ${result.error}`);
  }
}

/**
 * Check if notifications are configured
 */
export function isNotificationsEnabled(): boolean {
  return getConfig() !== null;
}
