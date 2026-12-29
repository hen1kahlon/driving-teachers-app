"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { post } from "@/lib/post";
import { STYLES } from "@/lib/video/rules";

type Props = {
  id: string; status: string; visuals: boolean; words: string[]; style: string; name: string; city: string; phone: string;
};

const send = async (path: string, body: unknown) => (await post(path, body))?.ok ?? false;

export function VideoEditor(p: Props) {
  const router = useRouter();
  const [words, setWords] = useState(p.words);
  const [style, setStyle] = useState(p.style);
  const [name, setName] = useState(p.name);
  const [city, setCity] = useState(p.city);
  const [phone, setPhone] = useState(p.phone);
  const [visuals, setVisuals] = useState(p.visuals);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function edit() {
    setBusy(true);
    setMsg(null);
    const saved = words.length === 0 || (await send("/videos/transcript", { id: p.id, words }));
    const queued = saved && (await send("/videos/render", { id: p.id, style, visuals, name, city, phone }));
    setBusy(false);
    if (!queued) return setMsg("לא הצלחנו לשלוח לעריכה. כדאי לבדוק שיש קליטה ושמספר הטלפון תקין, ולנסות שוב.");
    router.refresh();
  }

  return (
    <div className="card">
      {words.length > 0 && (
        <>
          <h3>התמלול (אפשר לתקן מילים)</h3>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }} dir="rtl">
            {words.map((w, i) => (
              <input key={i} value={w} size={Math.max(3, w.length + 1)} maxLength={40} onChange={(e) => setWords(words.map((x, j) => (j === i ? e.target.value : x)))} aria-label={`מילה ${i + 1}`} />
            ))}
          </div>
        </>
      )}
      <h3>סגנון</h3>
      {Object.entries(STYLES).map(([k, label]) => (
        <label key={k} style={{ marginInlineEnd: 12 }}>
          <input type="radio" name="style" checked={style === k} onChange={() => setStyle(k)} /> {label}
        </label>
      ))}
      <h3>המחשות</h3>
      <label><input type="checkbox" checked={visuals} onChange={(e) => setVisuals(e.target.checked)} /> להוסיף תמרורים והמחשות של צמתים ומעברי חציה כשמדברים עליהם</label>
      <h3>בלוק סיום</h3>
      <input aria-label="שם" placeholder="שם" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      <input aria-label="עיר" placeholder="עיר" value={city} maxLength={40} onChange={(e) => setCity(e.target.value)} />
      <input aria-label="טלפון" placeholder="טלפון" value={phone} maxLength={20} inputMode="tel" onChange={(e) => setPhone(e.target.value)} />
      <button className="btn" disabled={busy} onClick={edit}>{busy ? "שולח..." : p.status === "ready" ? "עריכה מחדש" : "עריכת הסרטון"}</button>
      {msg && <p role="alert">{msg}</p>}
    </div>
  );
}
