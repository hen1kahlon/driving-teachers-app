"use client";

import { createContext, useContext, useState } from "react";
import type { PrivateField } from "@/lib/mask";
import { revealDetails } from "./actions";

type Masks = Partial<Record<PrivateField, string>>;
type Open = Partial<Record<PrivateField, { value: string; was: string }>>;
const FAILED = "לא הצלחנו להציג את הפרטים. אפשר לנסות שוב.";

const Private = createContext<{ masks: Masks; open: Open; busy: boolean; show: (names: PrivateField[]) => void; hide: (names: PrivateField[]) => void; type: (name: PrivateField, value: string) => void } | null>(null);

/** Holds which details are shown. A detail that the teacher changed stays open until it is saved, so a change is never lost. */
export function PrivateFields({ masks, children }: { masks: Masks; children: React.ReactNode }) {
  const [open, setOpen] = useState<Open>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const all = Object.keys(masks) as PrivateField[];
  const closed = all.filter((n) => !open[n]);

  async function show(names: PrivateField[]) {
    setBusy(true);
    setFailed(false);
    const values = await revealDetails(names).catch(() => null);
    setBusy(false);
    if (!values) return setFailed(true);
    setOpen((o) => ({ ...Object.fromEntries(names.map((n) => [n, { value: values[n] ?? "", was: values[n] ?? "" }])), ...o }));
  }
  const hide = (names: PrivateField[]) => setOpen((o) => Object.fromEntries(Object.entries(o).filter(([n, v]) => !names.includes(n as PrivateField) || v.value !== v.was)));
  const type = (name: PrivateField, value: string) => setOpen((o) => ({ ...o, [name]: { value, was: o[name]?.was ?? "" } }));

  return (
    <Private.Provider value={{ masks, open, busy, show, hide, type }}>
      {all.length > 0 && (
        <div className="card">
          <p className="muted">פרטים רגישים מוסתרים. אפשר לשמור שינויים אחרים גם בלי להציג אותם.</p>
          <button type="button" className="btn secondary" disabled={busy} onClick={() => (closed.length ? show(closed) : hide(all))}>{closed.length ? "הצגת כל הפרטים" : "הסתרת הפרטים"}</button>
          {failed && <p className="error" role="alert">{FAILED}</p>}
        </div>
      )}
      {children}
    </Private.Provider>
  );
}

/** An input of the profile. When there is a stored value it starts masked, with a button that shows it. */
export function PrivateInput({ name, label, initial, ...rest }: { name: PrivateField; label: string; initial: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "name" | "id" | "value" | "defaultValue" | "onChange">) {
  const p = useContext(Private)!;
  const mask = p.masks[name], open = p.open[name];
  if (!mask) return <input id={name} name={name} defaultValue={initial} {...rest} />;
  return (
    <div className="private">
      {open ? (
        <input key="open" id={name} name={name} value={open.value} onChange={(e) => p.type(name, e.target.value)} {...rest} />
      ) : (
        <>
          <input type="hidden" name="kept" value={name} />
          <input key="masked" id={name} value={mask} readOnly dir="ltr" />
        </>
      )}
      {(!open || open.value === open.was) && (
        <button type="button" disabled={p.busy} aria-label={`${open ? "הסתרה" : "הצגה"}: ${label}`} onClick={() => (open ? p.hide([name]) : p.show([name]))}>{open ? "הסתרה" : "הצגה"}</button>
      )}
    </div>
  );
}

/** One masked detail inside a sentence, such as the address a package is going to. */
export function PrivateText({ name, mask, label }: { name: PrivateField; mask: string; label: string }) {
  const [value, setValue] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  async function toggle() {
    if (value !== null) return setValue(null);
    setState("busy");
    const got = (await revealDetails([name]).catch(() => null))?.[name];
    setState(got ? "idle" : "failed");
    if (got) setValue(got);
  }
  return (
    <span className="private-text">
      <bdi dir="ltr">{value ?? mask}</bdi>
      <button type="button" disabled={state === "busy"} aria-label={`${value === null ? "הצגה" : "הסתרה"}: ${label}`} onClick={toggle}>{value === null ? "הצגה" : "הסתרה"}</button>
      {state === "failed" && <span className="error" role="alert">{FAILED}</span>}
    </span>
  );
}
