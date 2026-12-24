import "server-only";
import { logEvent } from "@/lib/log";
import { createServiceClient } from "@/lib/supabase/server";
import { VIDEO_BUCKET } from "@/lib/video/rules";
import { ADAPTERS, PublishError, type PublishInput, type PublishResult } from "./adapters";
import type { Platform } from "./platforms";
import { openToken } from "./tokens";

/** Publishes every post whose time has come. Safe to call often; one post is claimed by one caller only. */
export async function runDuePosts(limit = 5, adapters: Record<Platform, (i: PublishInput) => Promise<PublishResult>> = ADAPTERS): Promise<{ published: number; failed: number }> {
  const svc = createServiceClient();
  await svc.rpc("close_stalled_posts");
  const { data: due } = await svc.from("video_posts").select("id").eq("status", "queued").lte("scheduled_at", new Date().toISOString()).order("scheduled_at").limit(limit);
  let published = 0, failed = 0;
  for (const { id } of due ?? []) {
    // The status change is the claim.
    const { data: claimed } = await svc.from("video_posts").update({ status: "publishing", claimed_at: new Date().toISOString() }).eq("id", id).eq("status", "queued").select("id, teacher_id, video_id, account_id, caption").maybeSingle();
    if (!claimed) continue;
    // Once the adapter is called, the post may be live. From then on an unclear failure is "unknown", never "failed".
    let sending = false, sent = false;
    try {
      const [{ data: video }, { data: acc }] = await Promise.all([
        svc.from("videos").select("edited_path, status, teacher_id").eq("id", claimed.video_id).single(),
        svc.from("social_accounts").select("platform, external_id, access_token_enc, expires_at, status, teacher_id").eq("id", claimed.account_id).single(),
      ]);
      // Every post is checked against its own teacher: the video and the account must both belong to the teacher who scheduled it.
      if (video && video.teacher_id !== claimed.teacher_id) throw new PublishError("owner_mismatch");
      if (acc && acc.teacher_id !== claimed.teacher_id) throw new PublishError("owner_mismatch");
      if (!video?.edited_path || video.status !== "approved") throw new PublishError("video_not_approved");
      if (!acc || acc.status !== "active") throw new PublishError("needs_reconnect");
      if (acc.expires_at && new Date(acc.expires_at).getTime() < Date.now()) throw new PublishError("token_expired");
      const { data: signed } = await svc.storage.from(VIDEO_BUCKET).createSignedUrl(video.edited_path, 3600);
      if (!signed) throw new PublishError("no_video_link");
      const token = await openToken(claimed.teacher_id, "access", acc.access_token_enc);
      sending = true;
      const r = await adapters[acc.platform as Platform]({
        token, externalId: acc.external_id, caption: claimed.caption, videoUrl: signed.signedUrl, fetch,
        fetchBytes: async () => new Uint8Array(await (await fetch(signed.signedUrl)).arrayBuffer()),
      });
      sent = true;
      const { error: saveErr } = await svc.from("video_posts").update({ status: "published", external_post_id: r.externalPostId, published_at: new Date().toISOString(), error_code: null }).eq("id", id);
      if (saveErr) throw saveErr; // it is live but we could not record it: handled below as unknown
      published++;
      logEvent({ event: "post.published", code: acc.platform });
    } catch (e) {
      // Unclear after sending: the network gave no clear answer, something unexpected broke, or the post went out but was not saved.
      const unclear = sent || (sending && (!(e instanceof PublishError) || e.ambiguous));
      const code = (sent ? "record_failed" : e instanceof PublishError ? e.code : sending ? "unexpected_after_send" : "failed").slice(0, 60);
      await svc.from("video_posts").update({ status: unclear ? "unknown" : "failed", error_code: code }).eq("id", id);
      if (code === "needs_reconnect" || code.endsWith("_401") || code.endsWith("_403") || code === "token_expired") {
        await svc.from("social_accounts").update({ status: "needs_reconnect" }).eq("id", claimed.account_id);
      }
      failed++;
      logEvent({ event: "post.failed", code });
    }
  }
  return { published, failed };
}
