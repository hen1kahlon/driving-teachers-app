/**
 * Addresses the scheduler (worker/edit-worker.ts) calls once a minute. Each one checks CRON_SECRET itself.
 * The worker and src/proxy.ts both read this list, so a new job cannot end up blocked by the login redirect.
 */
export const SCHEDULED_PATHS = ["/api/publish/run", "/api/support/mail", "/api/leads/purge"] as const;
