// One function per network. Each takes `fetch` so tests can answer instead of the real network.
// Not yet run against the real networks: that needs the developer apps' keys (see docs/publishing.md).
import type { Platform } from "./platforms";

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
export class PublishError extends Error {
  constructor(public code: string) { super(code); }
}

const GRAPH = "https://graph.facebook.com/v21.0";
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function json(res: Response, code: string): Promise<Record<string, unknown>> {
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new PublishError(`${code}_${res.status}`);
  return body;
}

export async function publishInstagram(i: PublishInput): Promise<PublishResult> {
  const sleep = i.sleep ?? wait;
  const created = await json(await i.fetch(`${GRAPH}/${i.externalId}/media`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${i.token}` },
    body: JSON.stringify({ media_type: "REELS", video_url: i.videoUrl, caption: i.caption }),
  }), "ig_container");
  const container = String(created.id ?? "");
  if (!container) throw new PublishError("ig_no_container");
  for (let n = 0; n < 40; n++) {
    const st = await json(await i.fetch(`${GRAPH}/${container}?fields=status_code`, { headers: { authorization: `Bearer ${i.token}` } }), "ig_status");
    if (st.status_code === "FINISHED") break;
    if (st.status_code === "ERROR" || st.status_code === "EXPIRED") throw new PublishError("ig_processing_failed");
    if (n === 39) throw new PublishError("ig_timeout");
    await sleep(5000);
  }
  const pub = await json(await i.fetch(`${GRAPH}/${i.externalId}/media_publish`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${i.token}` },
    body: JSON.stringify({ creation_id: container }),
  }), "ig_publish");
  return { externalPostId: String(pub.id ?? "") };
}

export async function publishFacebook(i: PublishInput): Promise<PublishResult> {
  const start = await json(await i.fetch(`${GRAPH}/${i.externalId}/video_reels`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${i.token}` },
    body: JSON.stringify({ upload_phase: "start" }),
  }), "fb_start");
  const videoId = String(start.video_id ?? ""), uploadUrl = String(start.upload_url ?? "");
  if (!videoId || !uploadUrl) throw new PublishError("fb_no_session");
  await json(await i.fetch(uploadUrl, { method: "POST", headers: { authorization: `OAuth ${i.token}`, file_url: i.videoUrl } }), "fb_upload");
  await json(await i.fetch(`${GRAPH}/${i.externalId}/video_reels`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${i.token}` },
    body: JSON.stringify({ upload_phase: "finish", video_id: videoId, video_state: "PUBLISHED", description: i.caption }),
  }), "fb_finish");
  return { externalPostId: videoId };
}

export async function publishYouTube(i: PublishInput): Promise<PublishResult> {
  const bytes = await i.fetchBytes();
  const title = (i.caption.split("\n")[0] || "סרטון").slice(0, 90);
  const meta = { snippet: { title: `${title} #Shorts`, description: `${i.caption}\n\n#Shorts` }, status: { privacyStatus: "public", selfDeclaredMadeForKids: false } };
  const init = await i.fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: { authorization: `Bearer ${i.token}`, "content-type": "application/json; charset=UTF-8", "x-upload-content-type": "video/mp4", "x-upload-content-length": String(bytes.length) },
    body: JSON.stringify(meta),
  });
  if (!init.ok) throw new PublishError(`yt_init_${init.status}`);
  const location = init.headers.get("location");
  if (!location) throw new PublishError("yt_no_upload_url");
  const up = await json(await i.fetch(location, { method: "PUT", headers: { "content-type": "video/mp4" }, body: bytes as unknown as BodyInit }), "yt_upload");
  return { externalPostId: String(up.id ?? "") };
}

export async function publishTikTok(i: PublishInput): Promise<PublishResult> {
  const bytes = await i.fetchBytes();
  const chunk = Math.min(bytes.length, 10 * 1024 * 1024);
  const total = Math.max(1, Math.ceil(bytes.length / chunk));
  const init = await json(await i.fetch("https://open.tiktokapis.com/v2/post/publish/video/init/", {
    method: "POST",
    headers: { authorization: `Bearer ${i.token}`, "content-type": "application/json; charset=UTF-8" },
    body: JSON.stringify({
      post_info: { title: i.caption.slice(0, 2200), privacy_level: "PUBLIC_TO_EVERYONE" },
      source_info: { source: "FILE_UPLOAD", video_size: bytes.length, chunk_size: chunk, total_chunk_count: total },
    }),
  }), "tt_init");
  const data = (init.data ?? {}) as { publish_id?: string; upload_url?: string };
  if (!data.upload_url || !data.publish_id) throw new PublishError("tt_no_upload_url");
  for (let n = 0; n < total; n++) {
    const from = n * chunk, to = Math.min(bytes.length, from + chunk) - 1;
    const part = bytes.subarray(from, to + 1);
    const res = await i.fetch(data.upload_url, { method: "PUT", headers: { "content-type": "video/mp4", "content-length": String(part.length), "content-range": `bytes ${from}-${to}/${bytes.length}` }, body: part as unknown as BodyInit });
    if (!res.ok && res.status !== 206) throw new PublishError(`tt_upload_${res.status}`);
  }
  return { externalPostId: data.publish_id };
}

export const ADAPTERS: Record<Platform, (i: PublishInput) => Promise<PublishResult>> = {
  instagram: publishInstagram,
  facebook: publishFacebook,
  youtube: publishYouTube,
  tiktok: publishTikTok,
};
