import { SCOPE_HE, type Scope } from "./grant";

export type NoticeRow = {
  id: string;
  scopes: string[];
  redeemed_at: string | null;
  access_expires_at: string | null;
  revoked_at: string | null;
  teacher_seen_at: string | null;
};

export type NoticeItem = {
  id: string;
  active: boolean;
  /** The teacher has not yet pressed "seen" for this session. */
  needsAck: boolean;
  /** Only a session that is still open can be cancelled. */
  canCancel: boolean;
  areas: string;
  enteredAt: string;
  endsAt: string;
};

/**
 * Which support sessions the teacher must be shown.
 * A session that is open now is always shown. A session that is over stays until the teacher presses "seen".
 * A code that was never redeemed is not a session and is not shown.
 */
export function noticeItems(rows: NoticeRow[], now = new Date()): NoticeItem[] {
  const out: NoticeItem[] = [];
  for (const g of rows) {
    if (!g.redeemed_at || !g.access_expires_at) continue;
    const active = !g.revoked_at && new Date(g.access_expires_at) > now;
    const needsAck = !g.teacher_seen_at;
    if (!active && !needsAck) continue;
    out.push({
      id: g.id,
      active,
      needsAck,
      canCancel: active,
      areas: g.scopes.map((s) => SCOPE_HE[s as Scope] ?? s).join(", "),
      enteredAt: g.redeemed_at,
      endsAt: g.revoked_at && new Date(g.revoked_at) < new Date(g.access_expires_at) ? g.revoked_at : g.access_expires_at,
    });
  }
  return out.sort((x, y) => (x.enteredAt < y.enteredAt ? 1 : -1));
}

export const NOTICE_LIMIT = 5;

/** Up to NOTICE_LIMIT sessions are shown in full; the rest are counted, never dropped silently. */
export function splitNotices(items: NoticeItem[]): { shown: NoticeItem[]; more: number } {
  return { shown: items.slice(0, NOTICE_LIMIT), more: Math.max(0, items.length - NOTICE_LIMIT) };
}
