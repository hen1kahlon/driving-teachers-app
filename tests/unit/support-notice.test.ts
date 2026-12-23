import { describe, expect, it } from "vitest";
import { noticeItems, splitNotices, type NoticeRow } from "@/lib/support/notice";

const NOW = new Date("2026-12-24T10:00:00Z");
const iso = (mins: number) => new Date(NOW.getTime() + mins * 60_000).toISOString();
const row = (o: Partial<NoticeRow> = {}): NoticeRow => ({
  id: "g1", scopes: ["expenses"], redeemed_at: iso(-10), access_expires_at: iso(20), revoked_at: null, teacher_seen_at: null, ...o,
});

describe("support notice", () => {
  it("a code that was never redeemed is not a session", () => {
    expect(noticeItems([row({ redeemed_at: null, access_expires_at: null })], NOW)).toEqual([]);
  });

  it("an open session is shown with a cancel button, and asks to be seen", () => {
    const [n] = noticeItems([row()], NOW);
    expect(n).toMatchObject({ active: true, canCancel: true, needsAck: true, areas: "הוצאות" });
  });

  it("an open session stays shown after 'seen', with the cancel button and without asking again", () => {
    const [n] = noticeItems([row({ teacher_seen_at: iso(-5) })], NOW);
    expect(n).toMatchObject({ active: true, canCancel: true, needsAck: false });
  });

  it("a finished session waits for 'seen', without a cancel button", () => {
    const [n] = noticeItems([row({ access_expires_at: iso(-1) })], NOW);
    expect(n).toMatchObject({ active: false, canCancel: false, needsAck: true });
    expect(noticeItems([row({ access_expires_at: iso(-1), teacher_seen_at: iso(0) })], NOW)).toEqual([]);
  });

  it("a cancelled session is over, and shows when it really ended", () => {
    const [n] = noticeItems([row({ revoked_at: iso(-3) })], NOW);
    expect(n).toMatchObject({ active: false, canCancel: false, needsAck: true, endsAt: iso(-3) });
  });

  it("several sessions are all shown, newest first, and none replaces another", () => {
    const rows = [row({ id: "old", redeemed_at: iso(-300), access_expires_at: iso(-270) }), row({ id: "new" }), row({ id: "mid", redeemed_at: iso(-100), access_expires_at: iso(-70) })];
    expect(noticeItems(rows, NOW).map((n) => n.id)).toEqual(["new", "mid", "old"]);
  });

  it("shows no student data: only areas and times", () => {
    const [n] = noticeItems([row({ scopes: ["expenses", "income", "accountant"] })], NOW);
    expect(Object.keys(n).sort()).toEqual(["active", "areas", "canCancel", "endsAt", "enteredAt", "id", "needsAck"]);
  });

  it("more than five unseen sessions are counted, not dropped", () => {
    const rows = Array.from({ length: 8 }, (_, i) => row({ id: `g${i}`, redeemed_at: iso(-1000 + i), access_expires_at: iso(-900 + i) }));
    const all = noticeItems(rows, NOW);
    expect(all).toHaveLength(8);
    const { shown, more } = splitNotices(all);
    expect(shown).toHaveLength(5);
    expect(more).toBe(3);
    expect(splitNotices(all.slice(0, 2))).toMatchObject({ more: 0 });
  });
});
