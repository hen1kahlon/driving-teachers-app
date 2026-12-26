import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { CATEGORY_HE, MONTH_HE, PAGE_STATUS_HE } from "@/lib/expenses/messages";
import { PAGE_COLUMNS, fmtDay, fmtMoney, signedInTeacher, toViews, type PageRow } from "@/lib/expenses/view";
import { israelDate } from "@/lib/expenses/checks";
import { selectAll } from "@/lib/supabase/select-all";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "הוצאות החודש" };

export default async function MonthPage({ params }: { params: Promise<{ month: string }> }) {
  const { month } = await params;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) notFound();
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  const supabase = await createClient();
  const rows = await selectAll<PageRow>(() => supabase.from("expense_pages").select(PAGE_COLUMNS, { count: "exact" }).eq("month", `${month}-01`));
  const order = (r: PageRow) => `${r.doc_date ?? "9999"} ${r.created_at} ${String(r.page_index).padStart(4, "0")}`;
  const pages = await toViews(teacherId, rows.sort((a, b) => order(a).localeCompare(order(b))));
  const counted = pages.filter((p) => p.status === "accepted");
  const others = pages.filter((p) => p.status !== "accepted");
  const sum = (list: typeof pages, f: "total_amount" | "vat_amount") => list.reduce((s, p) => s + Number(p[f] ?? 0), 0);
  const byCategory = new Map<string, number>();
  for (const p of counted) byCategory.set(p.category ?? "other", (byCategory.get(p.category ?? "other") ?? 0) + Number(p.total_amount ?? 0));

  return (
    <main>
      <TestBanner />
      <h1>הוצאות, {MONTH_HE(month)}</h1>
      <div className="card">
        <div className="row"><span>סה"כ הוצאות שנקלטו</span><strong className="amount">{fmtMoney(sum(counted, "total_amount"))} ₪</strong></div>
        <div className="row"><span>מתוכן מע"מ</span><span className="amount">{fmtMoney(sum(counted, "vat_amount"))} ₪</span></div>
        {[...byCategory.entries()].map(([c, v]) => (
          <div className="row" key={c}><span className="muted">{CATEGORY_HE[c]}</span><span className="amount muted">{fmtMoney(v)} ₪</span></div>
        ))}
      </div>

      <h2>נקלטו ({counted.length})</h2>
      {counted.map((p) => (
        <Link key={p.id} href={`/expenses/page/${p.id}`} className="card report-row">
          <div className="row">
            <strong>{p.vendor ?? "ספק לא ידוע"}</strong>
            <span className="amount">{fmtMoney(p.total_amount)} ₪</span>
          </div>
          <p className="muted">
            {fmtDay(p.doc_date)} · {CATEGORY_HE[p.category ?? "other"]}
            {p.vat_amount !== null && Number(p.vat_amount) !== 0 && <> · מע"מ <span className="amount">{fmtMoney(p.vat_amount)}</span></>}
            {p.flags.length > 0 && <span className="warn"> · יש הערה</span>}
          </p>
        </Link>
      ))}

      {others.length > 0 && <h2>לא נספרו ({others.length})</h2>}
      {others.map((p) => (
        <Link key={p.id} href={`/expenses/page/${p.id}`} className="card report-row review-row">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/expenses/page/${p.id}/image`} alt="" className="thumb" loading="lazy" />
          <div>
            <span className={`badge ${p.status}`}>{PAGE_STATUS_HE[p.status]}</span>
            <p>{p.vendor ?? `עמוד ${p.page_index}`}{p.total_amount !== null && <>, <span className="amount">{fmtMoney(p.total_amount)} ₪</span></>}</p>
            <p className="muted">הועלה ב-{fmtDay(israelDate(new Date(p.created_at)))}</p>
          </div>
        </Link>
      ))}
      <Link className="btn secondary" href={`/expenses/scan?month=${month}`}>צילום קבלה לחודש הזה</Link>
      <Link className="btn link" href="/expenses">חזרה להוצאות</Link>
    </main>
  );
}
