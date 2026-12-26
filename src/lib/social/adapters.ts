// One function per network. Each takes `fetch` so tests can answer instead of the real network.
// Not yet run against the real networks: that needs the developer apps' keys (see docs/publishing.md).
import { GRAPH_VERSION, type Platform } from "./platforms";

export type PublishInput = {
  token: string;
  externalId: string; // page id, IG user id, TikTok open id (unused for YouTube)
  caption: string;
  videoUrl: string; // short-lived public link to the video file
  fetchBytes: () => Promise<Uint8Array>; // for networks that need the file itself
  fetch: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
};
export type PublishResult = { externalPostId: string };
/**
 * `ambiguous` means the network may already have published the post (the request that publishes it got no clear answer).
 * Such a post is never called "failed" and never sent again: it becomes "unknown" and the teacher checks it.
 */
export class PublishError extends Error {
  constructor(public code: string, public ambiguous = false) { super(code); }
}

const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** At the step that publishes, these answers do not prove the post was refused: server errors, timeout, conflict (a retry may be a duplicate) and rate limit after processing. */
export const isAmbiguousStatus = (s: number) => s >= 500 || s === 408 || s === 409 || s === 429;

const TIKTOK_REASONS: Record<string, string> = {
  access_token_invalid: "needs_reconnect",
  scope_not_authorized: "needs_reconnect",
  privacy_level_option_mismatch: "tt_private_account",
  unaudited_client_can_only_post_to_private_accounts: "tt_not_audited",
  spam_risk_user_banned_from_posting: "tt_banned",
  spam_risk_too_many_posts: "rate_limited",
  reached_active_user_cap: "rate_limited",
  rate_limit_exceeded: "rate_limited",
};
const GOOGLE_REASONS: Record<string, string> = {
  authError: "needs_reconnect",
  expired: "needs_reconnect",
  insufficientPermissions: "needs_reconnect",
  quotaExceeded: "rate_limited",
  uploadLimitExceeded: "rate_limited",
  youtubeSignupRequired: "no_channel",
};
/** Why the network refused, from its own answer. The HTTP status is not enough: a full quota is also 403, and Meta answers 400 for an expired login. */
export function refusalReason(body: unknown): string | null {
  const e = (body as { error?: { code?: unknown; errors?: { reason?: string }[] } } | null)?.error;
  if (!e || typeof e !== "object") return null;
  if (typeof e.code === "string") return TIKTOK_REASONS[e.code] ?? null;
  const reason = e.errors?.[0]?.reason;
  if (reason) return GOOGLE_REASONS[reason] ?? null;
  const n = Number(e.code);
  if (n === 190 || n === 102 || n === 10 || (n >= 200 && n <= 299)) return "needs_reconnect"; // login ended, or a permission was taken back
  if ([4, 17, 32, 341, 613].includes(n) || (n >= 80001 && n <= 80014)) return "rate_limited";
  return null;
}

/** `final` marks the request that makes the post public. A server error or no answer there is ambiguous; a clear 4xx rejection is not. */
async function json(res: Response, code: string, final = false): Promise<Record<string, unknown>> {
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new PublishError(refusalReason(body) ?? `${code}_${res.status}`, final && isAmbiguousStatus(res.status));
  return body;
}
/** Any network failure that no step handles itself is a clear "not sent": only the final steps below treat it as ambiguous. */
function guarded(i: PublishInput): PublishInput {
  const real = i.fetch;
  return { ...i, fetch: (async (...a: Parameters<typeof fetch>) => { try { return await real(...a); } catch { throw new PublishError("network"); } }) as typeof fetch };
}
async function call(p: Promise<Response>, code: string, final = false): Promise<Response> {
  try { return await p; } catch { throw new PublishError(`${code}_network`, final); }
}

export async function publishInstagram(raw: PublishInput): Promise<PublishResult> {
  const i = guarded(raw);
  const sleep = i.sleep ?? wait;
  const created = await json(await i.fetch(`${GRAPH}/${i.externalId}/media`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${i.token}` },
    body: JSON.stringify({ media_type: "REELS", video_url: i.videoUrl, caption: i.caption }),
  }), "ig_container");
  const container = String(created.id ?? "");
  if (!container) throw new PublishError("ig_no_container");
  for (let n = 0; n < 24; n++) {
    const st = await json(await i.fetch(`${GRAPH}/${container}?fields=status_code`, { headers: { authorization: `Bearer ${i.token}` } }), "ig_status");
    if (st.status_code === "FINISHED") break;
    if (st.status_code === "ERROR" || st.status_code === "EXPIRED") throw new PublishError("ig_processing_failed");
    if (n === 23) throw new PublishError("ig_timeout");
    await sleep(10_000);
  }
  const pub = await json(await call(i.fetch(`${GRAPH}/${i.externalId}/media_publish`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${i.token}` },
    body: JSON.stringify({ creation_id: container }),
  }), "ig_publish", true), "ig_publish", true);
  return { externalPostId: String(pub.id ?? "") };
}

export async function publishFacebook(raw: PublishInput): Promise<PublishResult> {
  const i = guarded(raw);
  const start = await json(await i.fetch(`${GRAPH}/${i.externalId}/video_reels`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${i.token}` },
    body: JSON.stringify({ upload_phase: "start" }),
  }), "fb_start");
  const videoId = String(start.video_id ?? ""), uploadUrl = String(start.upload_url ?? "");
  if (!videoId || !uploadUrl) throw new PublishError("fb_no_session");
  await json(await i.fetch(uploadUrl, { method: "POST", headers: { authorization: `OAuth ${i.token}`, file_url: i.videoUrl } }), "fb_upload");
  await json(await call(i.fetch(`${GRAPH}/${i.externalId}/video_reels`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${i.token}` },
    body: JSON.stringify({ upload_phase: "finish", video_id: videoId, video_state: "PUBLISHED", description: i.caption }),
  }), "fb_finish", true), "fb_finish", true);
  return { externalPostId: videoId };
}

export async function publishYouTube(raw: PublishInput): Promise<PublishResult> {
  const i = guarded(raw);
  const bytes = await i.fetchBytes();
  const caption = i.caption.replace(/[<>]/g, ""); // YouTube refuses a title or a description with these signs
  const title = (caption.split("\n")[0].trim() || "סרטון").slice(0, 90).replace(/[\uD800-\uDBFF]$/, ""); // an emoji is not cut in half
  const meta = { snippet: { title: `${title} #Shorts`, description: `${caption}\n\n#Shorts` }, status: { privacyStatus: "public", selfDeclaredMadeForKids: false } };
  const init = await i.fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: { authorization: `Bearer ${i.token}`, "content-type": "application/json; charset=UTF-8", "x-upload-content-type": "video/mp4", "x-upload-content-length": String(bytes.length) },
    body: JSON.stringify(meta),
  });
  if (!init.ok) await json(init, "yt_init");
  const location = init.headers.get("location");
  if (!location) throw new PublishError("yt_no_upload_url");
  const up = await json(await call(i.fetch(location, { method: "PUT", headers: { "content-type": "video/mp4" }, body: bytes as unknown as BodyInit }), "yt_upload", true), "yt_upload", true);
  return { externalPostId: String(up.id ?? "") };
}

export async function publishTikTok(raw: PublishInput): Promise<PublishResult> {
  const i = guarded(raw);
  // TikTok requires asking first what this account may do. The teacher approved a public post: it is never sent as a private one instead.
  const creator = await json(await i.fetch("https://open.tiktokapis.com/v2/post/publish/creator_info/query/", {
    method: "POST",
    headers: { authorization: `Bearer ${i.token}`, "content-type": "application/json; charset=UTF-8" },
  }), "tt_creator");
  const allowed = (creator.data as { privacy_level_options?: string[] } | undefined)?.privacy_level_options ?? [];
  if (!allowed.includes("PUBLIC_TO_EVERYONE")) throw new PublishError("tt_private_account");
  const bytes = await i.fetchBytes();
  const chunk = Math.min(bytes.length, 10 * 1024 * 1024);
  // TikTok: a trailing piece under the 5 MB minimum is folded into the last chunk, so the count rounds down.
  const total = Math.max(1, Math.floor(bytes.length / chunk));
  const init = await json(await i.fetch("https://open.tiktokapis.com/v2/post/publish/video/init/", {
    method: "POST",
    headers: { authorization: `Bearer ${i.token}`, "content-type": "application/json; charset=UTF-8" },
    body: JSON.stringify({
      post_info: { title: i.caption.slice(0, 2200), privacy_level: "PUBLIC_TO_EVERYONE", brand_content_toggle: false, brand_organic_toggle: false },
      source_info: { source: "FILE_UPLOAD", video_size: bytes.length, chunk_size: chunk, total_chunk_count: total },
    }),
  }), "tt_init");
  const data = (init.data ?? {}) as { publish_id?: string; upload_url?: string };
  if (!data.upload_url || !data.publish_id) throw new PublishError("tt_no_upload_url");
  for (let n = 0; n < total; n++) {
    const from = n * chunk, to = (n === total - 1 ? bytes.length : from + chunk) - 1;
    const part = bytes.subarray(from, to + 1);
    const last = n === total - 1;
    const res = await call(i.fetch(data.upload_url, { method: "PUT", headers: { "content-type": "video/mp4", "content-length": String(part.length), "content-range": `bytes ${from}-${to}/${bytes.length}` }, body: part as unknown as BodyInit }), "tt_upload", last);
    if (!res.ok && res.status !== 206) throw new PublishError(`tt_upload_${res.status}`, last && isAmbiguousStatus(res.status));
  }
  return { externalPostId: data.publish_id };
}

export const ADAPTERS: Record<Platform, (i: PublishInput) => Promise<PublishResult>> = {
  instagram: publishInstagram,
  facebook: publishFacebook,
  youtube: publishYouTube,
  tiktok: publishTikTok,
};
