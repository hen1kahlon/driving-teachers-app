"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { post } from "@/lib/post";
import { lineText, retime, timeAfterCuts, toLines } from "@/lib/video/lines";
import { STYLES, VIDEO_PHONE } from "@/lib/video/rules";
import { keepSegments, type Word } from "@/lib/video/words";

type Source = "edited" | "raw";
type Props = {
  id: string; status: string; visuals: boolean; words: Word[]; duration: number; style: string; name: string; city: string; phone: string;
  /** Which files can be played, and whether the video can still be edited. */
  hasEdited: boolean; hasRaw: boolean; canEdit: boolean;
  children?: React.ReactNode;
};

const SAVE_AFTER_MS = 1200;
const TRY_AGAIN_MS = 5000;
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/** The player, which stays at the top, and under it the text of the video line by line. Every change is saved by itself. */
export function VideoEditor(p: Props) {
  const router = useRouter();
  const player = useRef<HTMLVideoElement>(null);
  const [source, setSource] = useState<Source>(p.hasEdited ? "edited" : "raw");
  const [now, setNow] = useState(0);
  const [noPlay, setNoPlay] = useState(false);
  const reloadedAt = useRef(0);

  const [lines, setLines] = useState(() => toLines(p.words).map((words) => ({ words, text: lineText(words) })));
  const [details, setDetails] = useState({ style: p.style, visuals: p.visuals, name: p.name, city: p.city, phone: p.phone });
  const [state, setState] = useState<"idle" | "waiting" | "saving" | "saved" | "failed">("idle");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const phoneOk = !details.phone.trim() || VIDEO_PHONE.test(details.phone.trim());

  // What is on the screen and what the server has. Kept outside the state, because saving runs later than the typing.
  const live = useRef({ lines, details });
  live.current = { lines, details };
  const wordsNow = () => live.current.lines.flatMap((l) => retime(l.words, l.text));
  const saved = useRef({ words: JSON.stringify(p.words.length ? lines.flatMap((l) => l.words) : []), details: JSON.stringify(details) });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const running = useRef<Promise<boolean> | null>(null);

  const save = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    // One at a time, so an older text never arrives after a newer one.
    if (running.current) await running.current;
    const words = wordsNow(), d = live.current.details;
    const w = JSON.stringify(words), x = JSON.stringify(d);
    const newWords = w !== saved.current.words, newDetails = x !== saved.current.details;
    if (!newWords && !newDetails) { setState((s) => (s === "waiting" ? "saved" : s)); return true; }
    setState("saving");
    const { phone, ...rest } = d;
    const body = { id: p.id, ...(newWords && { words }), ...(newDetails && { details: VIDEO_PHONE.test(phone.trim()) || !phone.trim() ? d : rest }) };
    running.current = post("/videos/transcript", body).then((r) => r?.ok ?? false);
    const ok = await running.current;
    running.current = null;
    if (ok) saved.current = { words: w, details: x };
    setState(ok ? "saved" : "failed");
    if (!ok) timer.current = setTimeout(() => void save(), TRY_AGAIN_MS);
    return ok;
  }, [p.id]);

  const changed = () => {
    setState("waiting");
    setMsg(null);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), SAVE_AFTER_MS);
  };
  const detail = (part: Partial<typeof details>) => { setDetails({ ...details, ...part }); changed(); };

  // Leaving the app or the page saves at once.
  useEffect(() => {
    if (!p.canEdit) return;
    const leave = () => { if (document.visibilityState === "hidden") void save(); };
    document.addEventListener("visibilitychange", leave);
    return () => { document.removeEventListener("visibilitychange", leave); void save().then(() => clearTimeout(timer.current)); };
  }, [save, p.canEdit]);

  // Where every line starts in the file that is playing now. Editing text never moves the cuts, so this is counted once.
  const starts = useMemo(() => {
    const cuts = keepSegments(p.words, p.duration || Infinity);
    return lines.map((l) => (source === "raw" ? l.words[0].s : timeAfterCuts(l.words[0].s, cuts)));
  }, [lines, source, p.words, p.duration]);
  const playing = now > 0 ? starts.findLastIndex((s) => s <= now + 0.05) : -1;

  function playFrom(t: number) {
    const v = player.current;
    if (!v) return;
    const go = () => { v.currentTime = Math.max(0, t); };
    if (v.readyState >= 1) go(); else v.addEventListener("loadedmetadata", go, { once: true });
    void v.play().catch(() => undefined);
  }

  /** The private link to the file ends after a while. One new link is asked for before saying that it cannot be played. */
  function playerFailed() {
    const v = player.current;
    if (!v || Date.now() - reloadedAt.current < 30_000) return setNoPlay(true);
    reloadedAt.current = Date.now();
    const at = v.currentTime;
    v.src = `/videos/${p.id}/file?source=${source}&again=${reloadedAt.current}`;
    if (at > 0) v.addEventListener("loadedmetadata", () => { v.currentTime = at; }, { once: true });
  }

  async function edit() {
    setBusy(true);
    setMsg(null);
    const ok = (await save()) && ((await post("/videos/render", { id: p.id, ...details }))?.ok ?? false);
    setBusy(false);
    if (!ok) return setMsg("לא הצלחנו לשלוח לעריכה. כדאי לבדוק שיש קליטה ולנסות שוב.");
    router.refresh();
  }

  return (
    <>
      {(p.hasEdited || p.hasRaw) && (
        <div className="video-top">
          <video
            key={source} ref={player} src={`/videos/${p.id}/file?source=${source}`} controls playsInline preload="metadata"
            aria-label={source === "edited" ? "הסרטון הערוך" : "הסרטון המקורי"}
            onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} onLoadedMetadata={() => setNoPlay(false)} onError={playerFailed}
          />
          {p.hasEdited && p.hasRaw && (
            <div className="tabs">
              {(["edited", "raw"] as const).map((s) => <button key={s} type="button" aria-pressed={source === s} onClick={() => { setSource(s); setNow(0); setNoPlay(false); }}>{s === "edited" ? "הסרטון הערוך" : "המקור"}</button>)}
            </div>
          )}
          {noPlay && <p className="warn">הדפדפן הזה לא מצליח לנגן את הקובץ. זה לא משפיע על העריכה.</p>}
          {p.canEdit && (
            <p className={state === "failed" ? "save-state error" : "save-state muted"} role="status">
              {state === "failed" ? "השינויים עוד לא נשמרו. ננסה שוב בעוד רגע." : state === "saved" ? "כל השינויים נשמרו." : state === "idle" ? "תיקונים נשמרים לבד." : "שומר..."}
            </p>
          )}
        </div>
      )}
      {p.children}
      {p.canEdit && (
        <div className="card">
          {lines.length > 0 && (
            <>
              <h3>הטקסט של הסרטון</h3>
              <p className="muted">לוחצים על שורה כדי לתקן, ועל השעה כדי לשמוע אותה.</p>
              <ol className="lines">
                {lines.map((l, i) => (
                  <li key={i} className={i === playing ? "now" : undefined}>
                    <button type="button" aria-label={`ניגון שורה ${i + 1}`} onClick={() => playFrom(starts[i])}>▶ <bdi dir="ltr">{clock(starts[i])}</bdi></button>
                    <div data-text={`${l.text} `}>
                      <textarea
                        rows={1} value={l.text} aria-label={`שורה ${i + 1}`}
                        onChange={(e) => { const text = e.target.value.replace(/\n/g, " "); setLines(lines.map((x, j) => (j === i ? { ...x, text } : x))); changed(); }}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
                        // An empty line has no meaning: what was said there comes back.
                        onBlur={() => { if (!l.text.trim()) setLines(lines.map((x, j) => (j === i ? { ...x, text: lineText(x.words) } : x))); void save(); }}
                      />
                    </div>
                  </li>
                ))}
              </ol>
            </>
          )}
          <h3>סגנון</h3>
          {Object.entries(STYLES).map(([k, label]) => (
            <label key={k} style={{ marginInlineEnd: 12 }}>
              <input type="radio" name="style" checked={details.style === k} onChange={() => detail({ style: k })} /> {label}
            </label>
          ))}
          <h3>המחשות</h3>
          <label><input type="checkbox" checked={details.visuals} onChange={(e) => detail({ visuals: e.target.checked })} /> להוסיף תמרורים והמחשות של צמתים ומעברי חציה כשמדברים עליהם</label>
          <h3>בלוק סיום</h3>
          <input aria-label="שם" placeholder="שם" value={details.name} maxLength={60} onChange={(e) => detail({ name: e.target.value })} />
          <input aria-label="עיר" placeholder="עיר" value={details.city} maxLength={40} onChange={(e) => detail({ city: e.target.value })} />
          <input aria-label="טלפון" placeholder="טלפון" value={details.phone} maxLength={20} inputMode="tel" aria-invalid={!phoneOk} onChange={(e) => detail({ phone: e.target.value })} />
          {!phoneOk && <p className="error">מספר הטלפון לא תקין.</p>}
          {p.status === "ready" && state !== "idle" && <p className="muted">כדי שהשינויים ייכנסו לסרטון, לוחצים על "עריכה מחדש".</p>}
          <button className="btn" disabled={busy || !phoneOk} onClick={edit}>{busy ? "שולח..." : p.status === "ready" ? "עריכה מחדש" : "עריכת הסרטון"}</button>
          {msg && <p className="error" role="alert">{msg}</p>}
        </div>
      )}
    </>
  );
}
