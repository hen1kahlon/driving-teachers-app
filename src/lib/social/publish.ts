import "server-only";
import { logEvent } from "@/lib/log";
import { createServiceClient } from "@/lib/supabase/server";
import { VIDEO_BUCKET } from "@/lib/video/rules";
import { ADAPTERS, PublishError } from "./adapters";
import type { Platform } from "./platforms";
import { openToken } from "./tokens";

/** Publishes every post whose time has come. Safe to call often; one post is claimed by one caller only. */
export async function runDuePosts(limit = 5): Promise<{ published: number; failed: number }> {
  const svc = createServiceClient();
  const { data: due } = await svc.from("video_posts").select("id").eq("status", "queued").lte("scheduled_at", new Date().toISOString()).order("scheduled_at").limit(limit);
  let published = 0, failed = 0;
  for (const { id } of due ?? []) {
    // The status change is the claim.
    const { data: claimed } = await svc.from("video_posts").update({ status: "publishing" }).eq("id", id).eq("status", "queued").select("id, teacher_id, video_id, account_id, caption").maybeSingle();
    if (!claimed) continue;
    try {
      const [{ data: video }, { data: acc }] = await Promise.all([
        svc.from("videos").select("edited_path, status").eq("id", claimed.video_id).single(),
        svc.from("social_accounts").select("platform, external_id, access_token_enc, expires_at, status").eq("id", claimed.account_id).single(),
      ]);
      if (!video?.edited_path || video.status !== "approved") throw new PublishError("video_not_approved");
      if (!acc || acc.status !== "active") throw new PublishError("needs_reconnect");
      if (acc.expires_at && new Date(acc.expires_at).getTime() < Date.now()) throw new PublishError("token_expired");
      const { data: signed } = await svc.storage.from(VIDEO_BUCKET).createSignedUrl(video.edited_path, 3600);
      if (!signed) throw new PublishError("no_video_link");
      const token = await openToken(claimed.teacher_id, "access", acc.access_token_enc);
      const r = await ADAPTERS[acc.platform as Platform]({
        token, externalId: acc.external_id, caption: claimed.caption, videoUrl: signed.signedUrl, fetch,
        fetchBytes: async () => new Uint8Array(await (await fetch(signed.signedUrl)).arrayBuffer()),
      });
      await svc.from("video_posts").update({ status: "published", external_post_id: r.externalPostId, published_at: new Date().toISOString(), error_code: null }).eq("id", id);
      published++;
      logEvent({ event: "post.published", code: acc.platform });
    } catch (e) {
      const code = (e instanceof PublishError ? e.code : "failed").slice(0, 60);
      await svc.from("video_posts").update({ status: "failed", error_code: code }).eq("id", id);
      if (code === "needs_reconnect" || code.endsWith("_401") || code.endsWith("_403") || code === "token_expired") {
        await svc.from("social_accounts").update({ status: "needs_reconnect" }).eq("id", claimed.account_id);
      }
      failed++;
      logEvent({ event: "post.failed", code });
    }
  }
  return { published, failed };
}
