/**
 * Client-side Supabase Client
 *
 * This client uses the anon key for browser-side operations.
 * For server-side operations, use supabase.ts instead.
 */

import { createClient, SupabaseClient } from "@supabase/supabase-js";
import type { SyncLog, LogLevel } from "./supabase";

// Re-export types
export type { SyncLog, LogLevel };

let supabaseClient: SupabaseClient | null = null;

export function getClientSupabase(): SupabaseClient | null {
  if (typeof window === "undefined") {
    return null;
  }

  if (supabaseClient) {
    return supabaseClient;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    console.warn("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY");
    return null;
  }

  supabaseClient = createClient(url, anonKey);
  return supabaseClient;
}

/**
 * Get recent logs from the sync_logs table (client-side)
 */
export async function getRecentLogsClient(limit: number = 50): Promise<SyncLog[]> {
  const client = getClientSupabase();
  if (!client) return [];

  const { data, error } = await client
    .from("sync_logs")
    .select("*")
    .order("timestamp", { ascending: false })
    .limit(limit);

  if (error) {
    console.error("Failed to fetch logs:", error);
    return [];
  }

  // Return in chronological order (oldest first)
  /* v8 ignore next -- @preserve Defensive: Supabase returns empty array, not null */
  return (data || []).reverse();
}

/**
 * Subscribe to new logs via Supabase Realtime
 * Returns an unsubscribe function
 */
export function subscribeToLogs(onNewLog: (log: SyncLog) => void): () => void {
  const client = getClientSupabase();
  if (!client) {
    console.warn("Supabase client not available - realtime logs disabled");
    return () => {};
  }

  const channel = client
    .channel("sync_logs_realtime")
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "sync_logs",
      },
      (payload) => {
        onNewLog(payload.new as SyncLog);
      }
    )
    .subscribe();

  return () => {
    void channel.unsubscribe();
  };
}
