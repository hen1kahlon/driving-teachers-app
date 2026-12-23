import { createClient } from "@/lib/supabase/server";
import { revokeSupportGrant } from "@/app/support/actions";
import { noticeItems, splitNotices, type NoticeRow } from "@/lib/support/notice";

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("he-IL", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" });

/**
 * Shown on every page of a signed-in teacher. A support session that is open stays visible until it ends.
 * A session that has ended stays visible until the teacher presses "seen". Nothing here carries student data.
 */
export async function SupportNotice() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return null;
  const { data } = await supabase
    .from("support_grants")
    .select("id, scopes, redeemed_at, access_expires_at, revoked_at, teacher_seen_at")
    .not("redeemed_at", "is", null)
    .order("redeemed_at", { ascending: false })
    .limit(50);
  const { shown: items, more } = splitNotices(noticeItems((data ?? []) as NoticeRow[]));
  if (!items.length) return null;
  return (
    <div className="support-notice" role="alert">
      {items.map((n) => (
        <div className="support-notice-item" key={n.id}>
          <strong>{n.active ? "התמיכה מחוברת עכשיו לחשבון שלך" : "התמיכה הייתה מחוברת לחשבון שלך"}</strong>
          <div>
            אזורים: {n.areas}. נכנסה ב-{fmt(n.enteredAt)}, {n.active ? `הגישה נגמרת ב-${fmt(n.endsAt)}` : `הגישה הסתיימה ב-${fmt(n.endsAt)}`}. קריאה בלבד.
          </div>
          <div className="row">
            {n.canCancel && (
              <form action={revokeSupportGrant}>
                <input type="hidden" name="id" value={n.id} />
                <button className="btn" type="submit">ביטול הגישה עכשיו</button>
              </form>
            )}
            {n.needsAck && (
              <form action="/support/seen" method="post">
                <input type="hidden" name="id" value={n.id} />
                <button className="btn secondary" type="submit">ראיתי</button>
              </form>
            )}
          </div>
        </div>
      ))}
      {more > 0 && (
        <div className="support-notice-item">
          <a href="/support">ועוד {more} כניסות של התמיכה שלא סומנו. לפתיחת יומן הגישה</a>
        </div>
      )}
    </div>
  );
}
