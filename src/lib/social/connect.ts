import "server-only";
import { logEvent } from "@/lib/log";
import { createServiceClient } from "@/lib/supabase/server";
import { redirectUri } from "./oauth";
import { GRAPH_VERSION, type Platform, type Provider } from "./platforms";
import { sealToken } from "./tokens";

type Found = { platform: Platform; externalId: string; name: string; access: string; refresh?: string | null; expiresInSec?: number | null };

const WAIT_MS = 20_000; // the teacher is looking at an empty page meanwhile
const get = async (url: string, headers: Record<string, string> = {}) => {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(WAIT_MS) });
  if (!r.ok) throw new Error(`http_${r.status}`);
  return (await r.json()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
};
const form = async (url: string, body: Record<string, string>) => {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body), signal: AbortSignal.timeout(WAIT_MS) });
  if (!r.ok) throw new Error(`http_${r.status}`);
  return (await r.json()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
};

async function discoverMeta(code: string): Promise<Found[]> {
  const id = process.env.META_APP_ID!, secret = process.env.META_APP_SECRET!;
  const short = await get(`https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token?${new URLSearchParams({ client_id: id, client_secret: secret, redirect_uri: redirectUri("meta"), code })}`);
  const long = await get(`https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token?${new URLSearchParams({ grant_type: "fb_exchange_token", client_id: id, client_secret: secret, fb_exchange_token: short.access_token })}`);
  const pages = await get(`https://graph.facebook.com/${GRAPH_VERSION}/me/accounts?${new URLSearchParams({ fields: "id,name,access_token,instagram_business_account{id,username}", access_token: long.access_token })}`);
  const out: Found[] = [];
  for (const p of (pages.data ?? []) as { id: string; name: string; access_token: string; instagram_business_account?: { id: string; username?: string } }[]) {
    // A page token taken from a long-lived user token does not expire.
    out.push({ platform: "facebook", externalId: p.id, name: p.name, access: p.access_token });
    if (p.instagram_business_account) out.push({ platform: "instagram", externalId: p.instagram_business_account.id, name: p.instagram_business_account.username ?? p.name, access: p.access_token });
  }
  return out;
}

async function discoverGoogle(code: string): Promise<Found[]> {
  const t = await form("https://oauth2.googleapis.com/token", { code, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, redirect_uri: redirectUri("google"), grant_type: "authorization_code" });
  const ch = await get("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", { authorization: `Bearer ${t.access_token}` });
  return ((ch.items ?? []) as { id: string; snippet?: { title?: string } }[]).map((c) => ({ platform: "youtube" as const, externalId: c.id, name: c.snippet?.title ?? "", access: t.access_token, refresh: t.refresh_token ?? null, expiresInSec: t.expires_in ?? null }));
}

async function discoverTikTok(code: string): Promise<Found[]> {
  const t = await form("https://open.tiktokapis.com/v2/oauth/token/", { client_key: process.env.TIKTOK_CLIENT_KEY!, client_secret: process.env.TIKTOK_CLIENT_SECRET!, code, grant_type: "authorization_code", redirect_uri: redirectUri("tiktok") });
  const u = await get("https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name", { authorization: `Bearer ${t.access_token}` });
  return [{ platform: "tiktok", externalId: String(t.open_id ?? u.data?.user?.open_id ?? ""), name: u.data?.user?.display_name ?? "", access: t.access_token, refresh: t.refresh_token ?? null, expiresInSec: t.expires_in ?? null }];
}

/** Finishes a connection: exchanges the code, finds the accounts, stores their tokens encrypted. Returns how many were connected. */
export async function finishConnect(provider: Provider, teacherId: string, code: string): Promise<number> {
  const found = await (provider === "meta" ? discoverMeta(code) : provider === "google" ? discoverGoogle(code) : discoverTikTok(code));
  const svc = createServiceClient();
  let n = 0;
  for (const f of found.filter((x) => x.externalId)) {
    const { error } = await svc.from("social_accounts").upsert(
      {
        teacher_id: teacherId, platform: f.platform, external_id: f.externalId, display_name: f.name.slice(0, 120),
        access_token_enc: await sealToken(teacherId, "access", f.access),
        refresh_token_enc: f.refresh ? await sealToken(teacherId, "refresh", f.refresh) : null,
        expires_at: f.expiresInSec ? new Date(Date.now() + f.expiresInSec * 1000).toISOString() : null,
        status: "active",
      },
      { onConflict: "teacher_id,platform,external_id" },
    );
    if (!error) n++;
  }
  logEvent({ event: "social.connect", code: provider, status: n ? "ok" : "none" });
  return n;
}
