"use client";

import { useMemo, useState, useTransition } from "react";
import { addSchool } from "./actions";

export type School = { id: string; name: string; city: string | null };

function norm(s: string) {
  return s
    .toLowerCase()
    .replace(/["'`׳״.,\-–_()/\\]/g, " ")
    .replace(/(^|\s)(בית\s+ספר\s+לנהיגה|בי\s*ס\s+לנהיגה|ביה\s*ס\s+לנהיגה|נהיגה)(?=\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function SchoolPicker({ schools, initialId, error }: { schools: School[]; initialId?: string | null; error?: string }) {
  const [list, setList] = useState(schools);
  const [selectedId, setSelectedId] = useState<string | null>(initialId ?? null);
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCity, setNewCity] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const selected = list.find((s) => s.id === selectedId) ?? null;
  const matches = useMemo(() => {
    const q = norm(query);
    if (!q) return list.slice(0, 30);
    return list.filter((s) => norm(`${s.name} ${s.city ?? ""}`).includes(q)).slice(0, 30);
  }, [list, query]);

  function onAdd() {
    setAddError(null);
    setNotice(null);
    startTransition(async () => {
      const res = await addSchool(newName, newCity);
      if (res.error || !res.id) {
        setAddError(res.error ?? "לא הצלחנו להוסיף");
        return;
      }
      const school: School = { id: res.id, name: res.name ?? newName.trim(), city: res.city ?? null };
      setList((prev) => (prev.some((s) => s.id === school.id) ? prev : [...prev, school]));
      setSelectedId(school.id);
      setAdding(false);
      setNotice(
        res.existed
          ? `בית הספר כבר ברשימה בשם "${school.name}${school.city ? `, ${school.city}` : ""}", אז בחרנו אותו. אם זה לא הוא, לחץ/י "שינוי".`
          : "הוספנו את בית הספר. נבדוק את השם ונאחד אותו אם הוא כפול.",
      );
    });
  }

  return (
    <div>
      <label htmlFor="school-search">באיזה בית ספר לנהיגה את/ה מלמד/ת?</label>
      <input type="hidden" name="schoolId" value={selectedId ?? ""} />
      {selected ? (
        <div className="chosen">
          <span>
            {selected.name}
            {selected.city ? `, ${selected.city}` : ""}
          </span>
          <button
            type="button"
            className="btn link"
            style={{ width: "auto", margin: 0 }}
            onClick={() => {
              setSelectedId(null);
              setNotice(null);
            }}
          >
            שינוי
          </button>
        </div>
      ) : adding ? (
        <div className="card">
          <label htmlFor="new-school">שם בית הספר</label>
          <input id="new-school" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <label htmlFor="new-city">עיר (לא חובה)</label>
          <input id="new-city" value={newCity} onChange={(e) => setNewCity(e.target.value)} />
          {addError && <p className="error">{addError}</p>}
          <button type="button" className="btn" disabled={pending} onClick={onAdd}>
            {pending ? "מוסיף..." : "הוספה"}
          </button>
          <button type="button" className="btn link" onClick={() => setAdding(false)}>
            חזרה לחיפוש
          </button>
        </div>
      ) : (
        <>
          <input
            id="school-search"
            placeholder="התחל/י להקליד שם או עיר"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
          />
          <ul className="list" aria-label="בתי ספר">
            {matches.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => setSelectedId(s.id)}>
                  {s.name}
                  {s.city ? <span className="muted">, {s.city}</span> : null}
                </button>
              </li>
            ))}
            <li>
              <button
                type="button"
                onClick={() => {
                  setAdding(true);
                  setNewName(query);
                }}
              >
                <strong>לא מצאתי את בית הספר שלי</strong>
              </button>
            </li>
          </ul>
        </>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
