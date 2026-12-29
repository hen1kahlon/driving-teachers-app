"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  add, change, COLORS, draw, EMPTY, forward, H, headOf, inside, isKerb, isSign, kindOf, layered, looksOf, MAX_POINTS, nameOf, pathOf, PLACES, planOf, reach, ready, remove, resized, routesOf, SELF, shown, SIGN_GROUPS, signsOf, snapped, THINGS, turned, W,
  type Board, type Color, type Item, type Mover, type Place, type SignGroup, type Stroke, type Thing,
} from "@/lib/board/board";
import { arrows, canUTurn, hasPriority, orderOf, uTurn } from "@/lib/board/priority";
import { Defs, Ground, Picture } from "./Drawings";

const clock = () => Date.now() / 1000;
const TABS = { place: "כביש", thing: "רכבים", sign: "תמרורים", more: "תוספות", pen: "ציור" } as const;
type Tab = keyof typeof TABS;
type Tool = "pen" | "arrow" | "eraser";
const TOOLS: Record<Tool, string> = { arrow: "חץ", pen: "קו חופשי", eraser: "מחק" };
const COLOR_NAMES: Record<Color, string> = { red: "אדום", yellow: "צהוב", white: "לבן", blue: "כחול", black: "שחור" };

type Grab = { how: "move"; id: number; dx: number; dy: number } | { how: "turn"; id: number } | { how: "draw" } | { how: "erase" } | { how: "tap" };

export function DrawingBoard() {
  const [board, setBoard] = useState<Board>(EMPTY);
  const [past, setPast] = useState<Board[]>([]);
  const [tab, setTab] = useState<Tab>("place");
  const [group, setGroup] = useState<SignGroup>("1");
  const [tool, setTool] = useState<Tool>("arrow");
  const [color, setColor] = useState<Color>("red");
  const [chosen, setChosen] = useState<number | null>(null);
  const [line, setLine] = useState<[number, number][] | null>(null);
  const [full, setFull] = useState(false);
  const [drive, setDrive] = useState<Map<number, Mover> | null>(null);
  const [second, setSecond] = useState(0);
  const [said, setSaid] = useState<{ board: Board; lines: string[]; stuck: boolean } | null>(null); // why this order, for the board it was said about
  const frame = useRef(0);
  const svg = useRef<SVGSVGElement>(null);
  const grab = useRef<(Grab & { pointer: number; before: Board; moved: boolean }) | null>(null);

  // Boards were once kept on the phone. Nothing is kept now, so what is still there goes away.
  useEffect(() => {
    try { for (const key of ["drawing-board", "drawing-board-2"]) localStorage.removeItem(key); } catch { /* the browser does not keep anything */ }
  }, []);
  // Every entry starts with a clean board. A phone often keeps the page alive behind other apps, so leaving the app cleans it too.
  // It also happens when the screen locks in the middle of a lesson: "undo" brings the board back.
  useEffect(() => {
    const leave = () => {
      if (document.visibilityState !== "hidden") return;
      cancelAnimationFrame(frame.current);
      grab.current = null;
      if (board.items.length || board.strokes.length) setPast((p) => [...p.slice(-49), board]);
      setBoard(EMPTY); setDrive(null); setLine(null); setChosen(null); setTab("place"); setFull(false);
    };
    document.addEventListener("visibilitychange", leave);
    return () => document.removeEventListener("visibilitychange", leave);
  }, [board]);

  // A finger that holds something moves only that thing. A finger on the empty road scrolls the page to the tools below.
  useEffect(() => {
    const stage = svg.current!;
    const hold = (e: TouchEvent) => { if (grab.current && grab.current.how !== "tap" && e.cancelable) e.preventDefault(); };
    stage.addEventListener("touchstart", hold, { passive: false });
    stage.addEventListener("touchmove", hold, { passive: false });
    return () => { stage.removeEventListener("touchstart", hold); stage.removeEventListener("touchmove", hold); };
  }, []);

  // One clock for all the lights that change by themselves.
  const lights = board.items.some((i) => i.state >= (SELF[i.what] ?? 99));
  useEffect(() => {
    if (!lights) return;
    const tick = () => setSecond(Math.floor(clock()));
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [lights]);

  // The example: every vehicle with an arrow goes along it, stops at a red light, waits a moment at the end and comes back.
  const routes = useMemo(() => routesOf(board), [board]);
  const plan = useMemo(() => planOf(board), [board]);
  const order = useMemo(() => orderOf(board), [board]);
  const bare = useMemo(() => arrows(board, color) !== board, [board, color]);
  const together = order.count > 1;
  const stop = () => { cancelAnimationFrame(frame.current); setDrive(null); };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  function play(only: number | null) {
    const all = only === null && together;
    setSaid(all ? { board, lines: order.unclear.length ? order.unclear : [...order.reasons, ...order.notes], stuck: order.unclear.length > 0 } : { board, lines: order.teach(only ?? routes[0]?.id), stuck: false });
    if (all && order.unclear.length) return;
    let movers = ready(board, only), before = 0, still = 0;
    const step = (time: number) => {
      const dt = before ? Math.min(0.1, (time - before) / 1000) : 0;
      before = time;
      movers = forward(movers, dt, clock(), plan, all ? order.gate : undefined);
      // At the end, or in front of a light that stays red because the teacher chose so.
      still = movers.every((m) => m.done || m.held) ? still + dt : 0;
      if (still > (movers.some((m) => m.held) ? 3 : 1.3)) return setDrive(null);
      setDrive(new Map(movers.map((m) => [m.start.id, m])));
      frame.current = requestAnimationFrame(step);
    };
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(step);
  }

  const keep = (before: Board) => setPast((p) => [...p.slice(-49), before]);
  const apply = (next: Board) => {
    if (next === board) return;
    keep(board);
    setBoard(next);
  };
  const undo = () => {
    if (!past.length) return;
    setBoard(past[past.length - 1]);
    setPast(past.slice(0, -1));
    setChosen(null);
  };
  const put = (what: Item["what"]) => {
    const next = add(board, what);
    if (next === board) return;
    apply(next);
    setChosen(next.items[next.items.length - 1].id);
  };

  const at = (e: React.PointerEvent): [number, number] => {
    const m = svg.current!.getScreenCTM()!.inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return [p.x, p.y];
  };
  const drawing = tab === "pen";

  function down(e: React.PointerEvent<SVGSVGElement>) {
    if (grab.current || (e.pointerType === "mouse" && e.button !== 0)) return; // one finger at a time
    const [x, y] = at(e);
    const hit = (e.target as Element).closest("[data-item],[data-turn]");
    const start = (g: Grab) => {
      grab.current = { ...g, pointer: e.pointerId, before: board, moved: false };
      svg.current!.setPointerCapture(e.pointerId);
    };
    if (drive) return start({ how: "tap" });
    if (drawing) {
      setChosen(null);
      if (tool === "eraser") { start({ how: "erase" }); erase(e); return; }
      start({ how: "draw" });
      const p = inside(x, y);
      setLine([[p.x, p.y]]);
      return;
    }
    const id = Number(hit?.getAttribute("data-item") ?? hit?.getAttribute("data-turn"));
    const item = hit && board.items.find((i) => i.id === id);
    if (!item) return start({ how: "tap" });
    setChosen(id);
    start(hit.hasAttribute("data-turn") ? { how: "turn", id } : { how: "move", id, dx: item.x - x, dy: item.y - y });
  }

  function erase(e: React.PointerEvent) {
    const id = Number(document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-line]")?.getAttribute("data-line"));
    if (id) { grab.current!.moved = true; setBoard((b) => remove(b, id)); }
  }

  function move(e: React.PointerEvent<SVGSVGElement>) {
    const g = grab.current;
    if (!g || g.pointer !== e.pointerId || g.how === "tap") return;
    const [x, y] = at(e);
    if (g.how === "erase") return erase(e);
    if (g.how === "draw") {
      const p = inside(x, y);
      setLine((l) => {
        if (!l || l.length >= MAX_POINTS) return l;
        const [a, b] = l[l.length - 1];
        return Math.hypot(p.x - a, p.y - b) < 4 ? l : [...l, [p.x, p.y]];
      });
      return;
    }
    if (g.how === "move") {
      const to = inside(x + g.dx, y + g.dy), was = g.before.items.find((i) => i.id === g.id)!;
      if (!g.moved && Math.hypot(to.x - was.x, to.y - was.y) < 4) return; // a touch that only chooses
      g.moved = true;
      setBoard((b) => change(b, g.id, snapped(b, was, to)));
      return;
    }
    g.moved = true;
    setBoard((b) => {
      const i = b.items.find((o) => o.id === g.id);
      if (!i) return b;
      // The handle of a sign is on the side of the drivers it is for: they come from there.
      const angle = turned((Math.atan2(y - i.y, x - i.x) * 180) / Math.PI, kindOf(i.what) === "stands" ? 270 : 90);
      const straight = Math.round(angle / 90) * 90; // easy to stand straight
      return change(b, g.id, { angle: turned(Math.abs(angle - straight) < 7 ? straight : angle, 0) });
    });
  }

  function up(e: React.PointerEvent<SVGSVGElement>) {
    const g = grab.current;
    if (!g || g.pointer !== e.pointerId) return;
    grab.current = null;
    if (g.how === "tap") {
      if (e.type === "pointercancel") return; // it became a scroll: what was chosen stays chosen
      if (drive) stop(); else setChosen(null);
    } else if (g.how === "draw") {
      if (line) apply(draw(board, { color, arrow: tool === "arrow", points: line }));
      setLine(null);
    } else if (g.moved) keep(g.before);
  }

  const item = drive ? undefined : board.items.find((i) => i.id === chosen);
  const looks = item ? looksOf(item.what) : [];
  const edit = (to: Parameters<typeof change>[2]) => item && apply(change(board, item.id, to));
  const drop = () => { if (item) { apply(remove(board, item.id)); setChosen(null); } };

  function key(e: React.KeyboardEvent, i: Item) {
    const by = { ArrowUp: [0, -10], ArrowDown: [0, 10], ArrowLeft: [-10, 0], ArrowRight: [10, 0] }[e.key];
    if (by) apply(change(board, i.id, inside(i.x + by[0], i.y + by[1])));
    else if (e.key === "Delete" || e.key === "Backspace") { apply(remove(board, i.id)); setChosen(null); }
    else if (e.key === "Enter" || e.key === " ") setChosen(i.id);
    else return;
    e.preventDefault();
  }

  const stroke = (s: Omit<Stroke, "id"> & { id?: number }) => (
    <g key={s.id ?? "now"} data-line={s.id} fill="none" strokeLinecap="round" strokeLinejoin="round" style={{ pointerEvents: drawing && tool === "eraser" ? "stroke" : "none" }}>
      <path d={pathOf(s.points)} stroke="transparent" strokeWidth={34} />
      {[["#0006", 11], [COLORS[s.color], 7]].map(([c, w]) => <path key={c} d={pathOf(s.points) + (s.arrow && s.points.length > 1 ? headOf(s.points) : "")} stroke={c as string} strokeWidth={w} />)}
    </g>
  );

  const shelf = (kinds: string[]) => (Object.keys(THINGS) as Thing[]).filter((t) => kinds.includes(THINGS[t].kind)).map((t) => (
    <button key={t} type="button" onClick={() => put(t)}>
      <svg viewBox="-85 -85 170 170" aria-hidden="true"><g transform={`scale(${74 / Math.max(reach(t), 32)})`}><Picture what={t} state={0} /></g></svg>{THINGS[t].name}
    </button>
  ));

  return (
    <div className={full ? "board full" : "board"}>
      <Defs />
      <div className="board-view">
      {/* The road is a picture of its own below, so it is not painted again while the cars move. */}
      <svg className="board-ground" viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><Ground place={board.place} /></svg>
      <svg ref={svg} className={drawing && !drive ? "board-stage draws" : drive ? "board-stage" : "board-stage grabs"} viewBox={`0 0 ${W} ${H}`} role="group" aria-label="לוח ציור" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {layered(board.items).map((i) => {
          const p = drive?.get(i.id) ?? i, stands = kindOf(i.what) === "stands", state = stands ? shown(i, second, plan) : p.state;
          return (
            <g key={i.id} data-item={i.id} className="board-item" tabIndex={0} role="button" aria-label={nameOf(i.what)} aria-pressed={i.id === chosen} onKeyDown={(e) => key(e, i)}
              transform={`translate(${p.x} ${p.y}) rotate(${stands ? 0 : p.angle}) scale(${i.size})`} style={{ pointerEvents: drawing ? "none" : "auto" }}>
              <circle r={isKerb(i.what) ? 26 : 42} fill="transparent" />
              <Picture what={i.what} state={state} angle={stands ? i.angle : 0} />
            </g>
          );
        })}
        {item && !drawing && (
          <g transform={`translate(${item.x} ${item.y}) rotate(${item.angle + (kindOf(item.what) === "stands" ? 180 : 0)})`}>
            <circle r={(reach(item.what) + 10) * item.size} fill="none" stroke="#1a5fd0" strokeWidth={4} strokeDasharray="10 8" pointerEvents="none" />
            <g data-turn={item.id} transform={`translate(0 ${-(reach(item.what) + 10) * item.size})`} style={{ cursor: "grab" }}>
              <circle r={34} fill="transparent" />
              <circle r={17} fill="#1a5fd0" stroke="#fff" strokeWidth={4} />
              <path d="M-7 2A7 7 0 1 1 3 7M3 7l-1 -7M3 7l7 -2" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" />
            </g>
          </g>
        )}
        <g opacity={drive ? 0.35 : 1}>{board.strokes.map(stroke)}</g>
        {line && stroke({ color, arrow: tool === "arrow", points: line })}
      </svg>
      </div>

      <div className="board-tools">
        {drive ? <button type="button" className="btn board-play" onClick={stop}>עצירה</button>
          : together ? (
            <div className="board-row board-go">
              <button type="button" className="btn board-play" onClick={() => play(null)}>▶ הפעלה לפי זכות קדימה</button>
              {routes.some((r) => r.id === chosen) && <button type="button" className="btn secondary board-play" onClick={() => play(chosen)}>רק הנבחר</button>}
            </div>
          ) : routes.length > 0 && <button type="button" className="btn board-play" onClick={() => play(routes.some((r) => r.id === chosen) ? chosen : null)}>▶ דוגמה: {routes.some((r) => r.id === chosen) || routes.length === 1 ? "נסיעה לפי החץ" : "כולם נוסעים לפי החצים"}</button>}
        {!drive && bare && <button type="button" className="btn secondary board-play" onClick={() => apply(arrows(board, color))}>חצים לפי האיתות של כל רכב</button>}
        {said?.board === board && said.lines.length > 0 && (
          <div className={said.stuck ? "warn board-why" : "notice board-why"} role="status">
            {said.stuck && <strong>אי אפשר להפעיל עדיין</strong>}
            {said.lines.map((l) => <div key={l}>{l}</div>)}
          </div>
        )}
        {item && !drawing && looks.length > 1 && (
          <div className="board-row board-looks" role="group" aria-label="מצב">
            {looks.map((name, n) => <button key={name} type="button" aria-pressed={item.state === n} onClick={() => item.state !== n && edit({ state: n })}>{name}</button>)}
          </div>
        )}
        {item && !drawing && canUTurn(board, item) && <button type="button" className="btn secondary board-play" onClick={() => apply(uTurn(board, item, color))}>חץ לפניית פרסה</button>}
        {item && !drawing ? (
          <div className="board-row" role="group" aria-label={nameOf(item.what)}>
            <button type="button" onClick={() => edit({ angle: turned(item.angle, 45) })}>סיבוב</button>
            <button type="button" aria-label="הגדלה" onClick={() => edit({ size: resized(item.size, 0.2) })}>גדול +</button>
            <button type="button" aria-label="הקטנה" onClick={() => edit({ size: resized(item.size, -0.2) })}>קטן −</button>

            <button type="button" className="danger" onClick={drop}>הסרה</button>
          </div>
        ) : (
          <div className="board-row">
            <button type="button" onClick={undo} disabled={!past.length}>ביטול פעולה</button>
            <button type="button" onClick={() => { apply({ ...EMPTY, place: board.place }); setChosen(null); }} disabled={!board.items.length && !board.strokes.length}>ניקוי הלוח</button>
            <button type="button" onClick={() => setFull(!full)} aria-pressed={full}>{full ? "מסך רגיל" : "מסך מלא"}</button>
          </div>
        )}

        <div className="tabs" role="group" aria-label="מה להוסיף">
          {(Object.keys(TABS) as Tab[]).map((t) => <button key={t} type="button" aria-pressed={t === tab} onClick={() => { setTab(t); setChosen(null); }}>{TABS[t]}</button>)}
        </div>

        {tab === "pen" ? (
          <>
            {!routes.length && <p className="muted board-hint">חץ שמתחיל ברכב מזיז אותו: מציירים, ולוחצים על הכפתור הירוק.{hasPriority(board.place) && " כשיש כמה רכבים בצומת, הם נוסעים לפי זכות הקדימה."}</p>}
            <div className="board-row">
              {(Object.keys(TOOLS) as Tool[]).map((t) => <button key={t} type="button" aria-pressed={t === tool} onClick={() => setTool(t)}>{TOOLS[t]}</button>)}
            </div>
            <div className="board-row">
              {(Object.keys(COLORS) as Color[]).map((c) => <button key={c} type="button" className="board-color" aria-label={COLOR_NAMES[c]} aria-pressed={c === color} onClick={() => { setColor(c); if (tool === "eraser") setTool("pen"); }}><span style={{ background: COLORS[c] }} /></button>)}
            </div>
          </>
        ) : (
          <>
          {tab === "sign" && (
            <div className="board-row board-groups" role="group" aria-label="סוג התמרור">
              {(["1", "2", "4", "3", "6"] as SignGroup[]).map((g) => <button key={g} type="button" aria-pressed={g === group} onClick={() => setGroup(g)}>{SIGN_GROUPS[g]}</button>)}
            </div>
          )}
          <div key={tab + group} className="board-shelf">
            {tab === "place" && (Object.keys(PLACES) as Place[]).map((p) => (
              <button key={p} type="button" aria-pressed={p === board.place} onClick={() => apply({ ...board, place: p })}>
                <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><Ground place={p} /></svg>{PLACES[p]}
              </button>
            ))}
            {tab === "thing" && shelf(["drives"])}
            {tab === "more" && shelf(["stands", "flat"])}
            {tab === "sign" && signsOf(group).map(([n, name]) => (
              <button key={n} type="button" onClick={() => isSign(`sign_${n}`) && put(`sign_${n}`)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/board/${n}.webp`} alt="" loading="lazy" width={56} height={56} />{name}
              </button>
            ))}
          </div>
          </>
        )}
      </div>
    </div>
  );
}
