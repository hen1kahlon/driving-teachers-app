import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { logEvent } from "@/lib/log";
import { PublishError } from "./adapters";
import type { Platform } from "./platforms";
import { openToken, sealToken } from "./tokens";

export type AccountTokens = { platform: string; access_token_enc: string; refresh_token_enc: string | null; expires_at: string | null };

/** Renewed this long before it ends, so it does not run out in the middle of an upload. */
const MARGIN_MS = 10 * 60_000;

type Renewed = { access: string; refresh: string | null; expiresInSec: number };
type Answer = { kind: "ok"; token: Renewed } | { kind: "refused" } | { kind: "temporary" };

/** Asks the network for a new access token. Docs: developers.tiktok.com/docs/en/oauth-refresh-a-user-access-token, developers.google.com/identity/protocols/oauth2/web-server */
async function ask(platform: Platform, refreshToken: string, f: typeof fetch): Promise<Answer> {
  const google = platform === "youtube";
  const id = google ? process.env.GOOGLE_CLIENT_ID : process.env.TIKTOK_CLIENT_KEY;
  const secret = google ? process.env.GOOGLE_CLIENT_SECRET : process.env.TIKTOK_CLIENT_SECRET;
  if (!id || !secret) return { kind: "temporary" };
  const res = await f(google ? "https://oauth2.googleapis.com/token" : "https://open.tiktokapis.com/v2/oauth/token/", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ [google ? "client_id" : "client_key"]: id, client_secret: secret, grant_type: "refresh_token", refresh_token: refreshToken }),
  }).catch(() => null);
  const body = (await res?.json().catch(() => null)) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string } | null;
  // Only this answer means the permission is really gone. Anything else may pass by itself.
  if (body?.error === "invalid_grant") return { kind: "refused" };
  if (!res?.ok || !body?.access_token) return { kind: "temporary" };
  return { kind: "ok", token: { access: body.access_token, refresh: body.refresh_token ?? null, expiresInSec: Number(body.expires_in) || 3600 } };
}

/**
 * The access token to publish with, renewed first when it is about to end. Meta page tokens have no end date.
 * Throws `token_expired` when the teacher must connect again, and `refresh_temporary` when trying later may work.
 */
export async function freshAccessToken(svc: SupabaseClient, teacherId: string, accountId: string, acc: AccountTokens, f: typeof fetch = fetch, pauseMs = 2000): Promise<string> {
  const left = acc.expires_at ? new Date(acc.expires_at).getTime() - Date.now() : Infinity;
  if (left > MARGIN_MS) return openToken(teacherId, "access", acc.access_token_enc);
  const current = () => openToken(teacherId, "access", acc.access_token_enc);
  if (!acc.refresh_token_enc || (acc.platform !== "youtube" && acc.platform !== "tiktok")) {
    if (left > 0) return current();
    throw new PublishError("token_expired");
  }

  const answer = await ask(acc.platform, await openToken(teacherId, "refresh", acc.refresh_token_enc), f);
  if (answer.kind === "temporary") {
    logEvent({ event: "social.refresh", status: "temporary", code: acc.platform });
    if (left > 0) return current();
    throw new PublishError("refresh_temporary");
  }
  if (answer.kind === "refused") {
    // TikTok replaces the refresh token every time. Another post of the same account may have just renewed it.
    await new Promise((r) => setTimeout(r, pauseMs));
    const { data: now, error } = await svc.from("social_accounts").select("access_token_enc, refresh_token_enc, expires_at, status").eq("id", accountId).eq("teacher_id", teacherId).maybeSingle();
    if (error) throw new PublishError("refresh_temporary");
    const renewed = now?.status === "active" && now.access_token_enc !== acc.access_token_enc && new Date(now.expires_at ?? 0).getTime() > Date.now();
    if (renewed) return openToken(teacherId, "access", now.access_token_enc);
    logEvent({ event: "social.refresh", status: "refused", code: acc.platform });
    throw new PublishError("token_expired");
  }

  const t = answer.token;
  // Written only over the token we started from: an account disconnected meanwhile must stay disconnected.
  const { data: saved, error } = await svc
    .from("social_accounts")
    .update({
      access_token_enc: await sealToken(teacherId, "access", t.access),
      ...(t.refresh ? { refresh_token_enc: await sealToken(teacherId, "refresh", t.refresh) } : {}),
      expires_at: new Date(Date.now() + t.expiresInSec * 1000).toISOString(),
    })
    .eq("id", accountId)
    .eq("teacher_id", teacherId)
    .eq("status", "active")
    .eq("refresh_token_enc", acc.refresh_token_enc)
    .select("id");
  if (error) logEvent({ event: "social.refresh", status: "save_failed", code: error.code });
  else if (!saved.length) {
    const { data: now } = await svc.from("social_accounts").select("status").eq("id", accountId).maybeSingle();
    if (now?.status !== "active") throw new PublishError("needs_reconnect");
  } else logEvent({ event: "social.refresh", status: "ok", code: acc.platform });
  return t.access;
}
