import "server-only";
import { logEvent } from "@/lib/log";
import { createServiceClient } from "@/lib/supabase/server";
import { VIDEO_BUCKET } from "@/lib/video/rules";
import { ADAPTERS, PublishError, type PublishInput, type PublishResult } from "./adapters";
import type { Platform } from "./platforms";
import { freshAccessToken } from "./refresh";

/** The route may run for 5 minutes and one Instagram post may take 4. A post is not started when there may be no time to finish it. */
const START_WITHIN_MS = 45_000;

/** Publishes every post whose time has come. Safe to call often; one post is claimed by one caller only. */
export async function runDuePosts(limit = 5, adapters: Record<Platform, (i: PublishInput) => Promise<PublishResult>> = ADAPTERS): Promise<{ published: number; failed: number }> {
  const began = Date.now();
  const svc = createServiceClient();
  await svc.rpc("close_stalled_posts");
  const { data: due } = await svc.from("video_posts").select("id").eq("status", "queued").lte("scheduled_at", new Date().toISOString()).order("scheduled_at").limit(limit);
  let published = 0, failed = 0;
  for (const { id } of due ?? []) {
    if (Date.now() - began > START_WITHIN_MS) break; // the rest stay queued for the next call, a minute later
    // The status change is the claim.
    const { data: claimed } = await svc.from("video_posts").update({ status: "publishing", claimed_at: new Date().toISOString() }).eq("id", id).eq("status", "queued").select("id, teacher_id, video_id, account_id, caption").maybeSingle();
    if (!claimed) continue;
    // Once the adapter is called, the post may be live. From then on an unclear failure is "unknown", never "failed".
    let sending = false, sent = false;
    try {
      const [{ data: video, error: e1 }, { data: acc, error: e2 }] = await Promise.all([
        svc.from("videos").select("edited_path, status, teacher_id").eq("id", claimed.video_id).maybeSingle(),
        svc.from("social_accounts").select("platform, external_id, access_token_enc, refresh_token_enc, expires_at, status, teacher_id").eq("id", claimed.account_id).maybeSingle(),
      ]);
      if (e1 || e2) throw new PublishError("read_failed"); // says nothing about the account
      // Every post is checked against its own teacher: the video and the account must both belong to the teacher who scheduled it.
      if (video && video.teacher_id !== claimed.teacher_id) throw new PublishError("owner_mismatch");
      if (acc && acc.teacher_id !== claimed.teacher_id) throw new PublishError("owner_mismatch");
      if (!video?.edited_path || video.status !== "approved") throw new PublishError("video_not_approved");
      if (!acc || acc.status !== "active") throw new PublishError("needs_reconnect");
      const token = await freshAccessToken(svc, claimed.teacher_id, claimed.account_id, acc);
      const { data: signed } = await svc.storage.from(VIDEO_BUCKET).createSignedUrl(video.edited_path, 3600);
      if (!signed) throw new PublishError("no_video_link");
      sending = true;
      const r = await adapters[acc.platform as Platform]({
        token, externalId: acc.external_id, caption: claimed.caption, videoUrl: signed.signedUrl, fetch,
        fetchBytes: async () => {
          // Nothing was sent to the network yet, so a failure here is a clear "not sent".
          const res = await fetch(signed.signedUrl).catch(() => null);
          const bytes = res?.ok ? await res.arrayBuffer().catch(() => null) : null;
          if (!bytes?.byteLength) throw new PublishError("no_video_file");
          return new Uint8Array(bytes);
        },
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
      if (code === "needs_reconnect" || code.endsWith("_401") || code === "token_expired") {
        // Only an active one: an account that was disconnected meanwhile stays disconnected.
        await svc.from("social_accounts").update({ status: "needs_reconnect" }).eq("id", claimed.account_id).eq("status", "active");
      }
      failed++;
      logEvent({ event: "post.failed", code });
    }
  }
  return { published, failed };
}
