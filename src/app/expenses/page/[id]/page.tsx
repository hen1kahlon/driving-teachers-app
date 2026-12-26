import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ConfirmDelete, KEEP_BY_LAW } from "@/components/ConfirmDelete";
import { TestBanner } from "@/components/TestBanner";
import { CATEGORY_HE, DOC_TYPE_HE, MONTH_HE, PAGE_FLAG_HE, PAGE_STATUS_HE } from "@/lib/expenses/messages";
import { PAGE_COLUMNS, fmtDay, fmtMoney, signedInTeacher, toViews, type PageRow, type PageView } from "@/lib/expenses/view";
import { createClient } from "@/lib/supabase/server";
import { deletePage, resolveDuplicate } from "./actions";
import { ManualForm } from "./ManualForm";
import { VatForm } from "./VatForm";

export const metadata = { title: "מסמך הוצאה" };

function Fields({ p }: { p: PageView }) {
  const rows: [string, React.ReactNode][] = [
    ["ספק", p.vendor],
    ["ח.פ / ע.מ של הספק", p.vendorBusinessId],
    ["סוג מסמך", p.document_type ? DOC_TYPE_HE[p.document_type] : null],
    ["תאריך", p.doc_date ? `${fmtDay(p.doc_date)}${p.doc_time ? `, ${p.doc_time}` : ""}` : null],
    ["סכום כולל מע\"מ", p.total_amount !== null ? <span className="amount">{fmtMoney(p.total_amount)} ₪</span> : null],
    ["מע\"מ", p.vat_amount !== null ? <span className="amount">{fmtMoney(p.vat_amount)} ₪</span> : null],
    ["מספר חשבונית / קבלה", p.invoiceNumber],
    ["מספר הקצאה", p.allocationNumber],
    ["מספר עסקה", p.transactionNumber],
    ["סיווג", p.category ? CATEGORY_HE[p.category] : null],
    ["מספר רכב", p.vehicle],
    ["שויך לחודש", MONTH_HE(p.month)],
  ];
  return (
    <table className="fields">
      <tbody>
        {rows
          .filter(([, v]) => v !== null && v !== "")
          .map(([k, v]) => (
            <tr key={k}>
              <th scope="row">{k}</th>
              <td>{v}</td>
            </tr>
          ))}
      </tbody>
    </table>
  );
}

const ERR_HE: Record<string, string> = {
  save: "השינוי לא נשמר. אפשר לנסות שוב.",
  allocation: "מספר הקצאה הוא בן 9 ספרות. אפשר לתקן, או להשאיר ריק.",
  invoice: "מספר העוסק של הספק הוא בן 9 ספרות, ומספר החשבונית עד 40 תווים. אפשר לתקן, או להשאיר ריק.",
  delete: "המחיקה לא הצליחה, והעמוד עוד כאן. אפשר לנסות שוב.",
};

export default async function ExpensePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ e?: string }> }) {
  const { id } = await params;
  const { e } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  const supabase = await createClient();
  const { data, error } = await supabase.from("expense_pages").select(PAGE_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error("expense_read_failed");
  if (!data) notFound();
  const [p] = await toViews(teacherId, [data as PageRow]);
  const { data: upload } = await supabase.from("expense_uploads").select("channel").eq("id", p.upload_id).maybeSingle();
  const fromCamera = upload?.channel === "camera";
  let other: PageView | null = null;
  if (p.duplicate_of) {
    const { data: o, error: otherErr } = await supabase.from("expense_pages").select(PAGE_COLUMNS).eq("id", p.duplicate_of).maybeSingle();
    if (otherErr) throw new Error("expense_read_failed");
    if (o) [other] = await toViews(teacherId, [o as PageRow]);
  }
  const initial = {
    vendor: p.vendor ?? "",
    date: p.doc_date ?? "",
    total: p.total_amount !== null ? String(Number(p.total_amount)) : "",
    vat: p.vat_amount !== null ? String(Number(p.vat_amount)) : "",
    category: p.category ?? "other",
    vehicle: p.vehicle ?? "",
  };
  const flags = p.flags.filter((f) => PAGE_FLAG_HE[f]);

  return (
    <main>
      <TestBanner />
      <h1>{p.vendor ?? "עמוד מהקבלות"}</h1>
      <p>
        <span className={`badge ${p.status}`}>{PAGE_STATUS_HE[p.status]}</span>
      </p>
      {e && <p className="error" role="alert">{ERR_HE[e] ?? ERR_HE.save}</p>}

      {p.status === "possible_duplicate" && other && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>האם זו אותה הוצאה?</h2>
          <p className="muted">מצאנו הוצאה שכבר נקלטה עם אותו ספק, תאריך וסכום. כל עוד לא החלטת, העמוד הזה לא נספר.</p>
          <div className="pair">
            <figure style={{ margin: 0 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/expenses/page/${p.id}/image`} alt="העמוד החדש" />
              <figcaption className="muted">החדש</figcaption>
            </figure>
            <figure style={{ margin: 0 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/expenses/page/${other.id}/image`} alt="ההוצאה שכבר נקלטה" />
              <figcaption className="muted">כבר נקלט</figcaption>
            </figure>
          </div>
          <p>
            {other.vendor}, {fmtDay(other.doc_date)}, <span className="amount">{fmtMoney(other.total_amount)} ₪</span>
          </p>
          <div className="btn-row">
            <form action={resolveDuplicate.bind(null, p.id, "duplicate")} style={{ flex: 1 }}>
              <button className="btn" type="submit">כן, כפילות. לא לספור</button>
            </form>
            <form action={resolveDuplicate.bind(null, p.id, "separate")} style={{ flex: 1 }}>
              <button className="btn secondary" type="submit">לא, הוצאה נפרדת</button>
            </form>
          </div>
        </div>
      )}

      {p.status === "unreadable" && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>לא הצלחנו לקרוא את העמוד</h2>
          <p className="muted">אפשר להקליד את הפרטים מהקבלה, או למחוק את העמוד אם הוא לא הוצאה. העמוד נשמר כמו שהוא לרואה החשבון.</p>
          <ManualForm pageId={p.id} initial={initial} submitLabel="שמירה וספירה כהוצאה" />
        </div>
      )}

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="page-image" src={`/expenses/page/${p.id}/image`} alt={fromCamera ? "הקבלה אחרי יישור וניקוי" : "העמוד כפי שהועלה"} />
      {fromCamera && (
        <p className="muted">
          זו הקבלה אחרי יישור וניקוי. <a href={`/expenses/page/${p.id}/original`} target="_blank" rel="noopener">הצילום המקורי</a> נשמר גם הוא.
        </p>
      )}

      {p.status !== "unreadable" && p.status !== "pending" && p.status !== "processing" && (
        <div className="card">
          <Fields p={p} />
        </div>
      )}

      {(p.status === "pending" || p.status === "processing") && (
        <details className="card">
          <summary>לא מחכים לקריאה? אפשר להקליד את הפרטים</summary>
          <p className="muted">אחרי השמירה העמוד נספר כהוצאה, ולא ייקרא אוטומטית.</p>
          <ManualForm pageId={p.id} initial={initial} submitLabel="שמירה וספירה כהוצאה" />
        </details>
      )}

      {flags.length > 0 && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>הערות</h2>
          <ul>
            {flags.map((f) => (
              <li key={f}>{PAGE_FLAG_HE[f]}</li>
            ))}
          </ul>
        </div>
      )}

      {p.status !== "unreadable" && p.status !== "pending" && p.status !== "processing" && (
        <details className="card">
          <summary>תיקון פרטים</summary>
          <ManualForm pageId={p.id} initial={initial} submitLabel="שמירת התיקון" />
        </details>
      )}

      {p.status === "accepted" && <VatForm p={p} />}

      <ConfirmDelete label="מחיקת העמוד" warning={KEEP_BY_LAW}>
        <form action={deletePage.bind(null, p.id)}>
          <button className="btn danger-solid" type="submit">כן, למחוק</button>
        </form>
      </ConfirmDelete>
      <Link className="btn link" href={`/expenses/month/${p.month.slice(0, 7)}`}>לחודש {MONTH_HE(p.month)}</Link>
      <Link className="btn link" href="/expenses">חזרה להוצאות</Link>
    </main>
  );
}
