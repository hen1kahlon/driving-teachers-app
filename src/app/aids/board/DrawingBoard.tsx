"use client";

import { useEffect, useRef, useState } from "react";
import {
  add, change, COLORS, draw, EMPTY, H, headOf, inside, isSign, MAX_POINTS, nameOf, pathOf, PLACES, read, remove, resized, SIGNS, statesOf, THINGS, turned, W,
  type Board, type Color, type Item, type Place, type Stroke, type Thing,
} from "@/lib/board/board";
import { Ground, Picture, reach } from "./Drawings";

const KEPT = "drawing-board";
const TABS = { place: "כביש", thing: "רכבים", sign: "תמרורים", pen: "ציור" } as const;
type Tab = keyof typeof TABS;
type Tool = "pen" | "arrow" | "eraser";
const TOOLS: Record<Tool, string> = { arrow: "חץ", pen: "קו חופשי", eraser: "מחק" };
const COLOR_NAMES: Record<Color, string> = { red: "אדום", yellow: "צהוב", white: "לבן", blue: "כחול", black: "שחור" };

type Grab = { how: "move"; id: number; dx: number; dy: number } | { how: "turn"; id: number } | { how: "draw" } | { how: "erase" };

export function DrawingBoard() {
  const [board, setBoard] = useState<Board>(EMPTY);
  const [past, setPast] = useState<Board[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<Tab>("place");
  const [tool, setTool] = useState<Tool>("arrow");
  const [color, setColor] = useState<Color>("red");
  const [chosen, setChosen] = useState<number | null>(null);
  const [line, setLine] = useState<[number, number][] | null>(null);
  const [full, setFull] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const grab = useRef<(Grab & { pointer: number; before: Board; moved: boolean }) | null>(null);

  // The last board stays on this device only, so a refresh in the middle of a lesson does not lose it.
  useEffect(() => {
    try { setBoard(read(localStorage.getItem(KEPT))); } catch { /* the browser does not keep anything */ }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(KEPT, JSON.stringify(board)); } catch { /* no room: the board still works */ }
  }, [board, loaded]);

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
    if (!item) return setChosen(null);
    setChosen(id);
    start(hit.hasAttribute("data-turn") ? { how: "turn", id } : { how: "move", id, dx: item.x - x, dy: item.y - y });
  }

  function erase(e: React.PointerEvent) {
    const id = Number(document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-line]")?.getAttribute("data-line"));
    if (id) { grab.current!.moved = true; setBoard((b) => remove(b, id)); }
  }

  function move(e: React.PointerEvent<SVGSVGElement>) {
    const g = grab.current;
    if (!g || g.pointer !== e.pointerId) return;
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
      setBoard((b) => change(b, g.id, to));
      return;
    }
    g.moved = true;
    setBoard((b) => {
      const i = b.items.find((o) => o.id === g.id);
      if (!i) return b;
      const angle = turned((Math.atan2(y - i.y, x - i.x) * 180) / Math.PI, 90);
      const straight = Math.round(angle / 90) * 90; // easy to stand straight
      return change(b, g.id, { angle: turned(Math.abs(angle - straight) < 7 ? straight : angle, 0) });
    });
  }

  function up(e: React.PointerEvent<SVGSVGElement>) {
    const g = grab.current;
    if (!g || g.pointer !== e.pointerId) return;
    grab.current = null;
    if (g.how === "draw") {
      if (line) apply(draw(board, { color, arrow: tool === "arrow", points: line }));
      setLine(null);
    } else if (g.moved) keep(g.before);
  }

  const item = board.items.find((i) => i.id === chosen);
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

  return (
    <div className={full ? "board full" : "board"}>
      <svg ref={svg} className="board-stage" viewBox={`0 0 ${W} ${H}`} role="group" aria-label="לוח ציור" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <Ground place={board.place} />
        {board.items.map((i) => (
          <g key={i.id} data-item={i.id} className="board-item" tabIndex={0} role="button" aria-label={nameOf(i.what)} aria-pressed={i.id === chosen} onKeyDown={(e) => key(e, i)}
            transform={`translate(${i.x} ${i.y}) rotate(${i.angle}) scale(${i.size})`} style={{ pointerEvents: drawing ? "none" : "auto" }}>
            <circle r={42} fill="transparent" />
            <Picture what={i.what} state={i.state} />
          </g>
        ))}
        {item && !drawing && (
          <g transform={`translate(${item.x} ${item.y}) rotate(${item.angle})`}>
            <circle r={(reach(item.what) + 10) * item.size} fill="none" stroke="#1a5fd0" strokeWidth={4} strokeDasharray="10 8" pointerEvents="none" />
            <g data-turn={item.id} transform={`translate(0 ${-(reach(item.what) + 10) * item.size})`} style={{ cursor: "grab" }}>
              <circle r={34} fill="transparent" />
              <circle r={17} fill="#1a5fd0" stroke="#fff" strokeWidth={4} />
              <path d="M-7 2A7 7 0 1 1 3 7M3 7l-1 -7M3 7l7 -2" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" />
            </g>
          </g>
        )}
        {board.strokes.map(stroke)}
        {line && stroke({ color, arrow: tool === "arrow", points: line })}
      </svg>

      <div className="board-tools">
        {item && !drawing ? (
          <div className="board-row" role="group" aria-label={nameOf(item.what)}>
            <button type="button" onClick={() => edit({ angle: turned(item.angle, 45) })}>סיבוב</button>
            <button type="button" aria-label="הגדלה" onClick={() => edit({ size: resized(item.size, 0.2) })}>גדול +</button>
            <button type="button" aria-label="הקטנה" onClick={() => edit({ size: resized(item.size, -0.2) })}>קטן −</button>
            {statesOf(item.what) > 1 && <button type="button" onClick={() => edit({ state: (item.state + 1) % statesOf(item.what) })}>{item.what === "light" ? "החלפת אור" : "איתות / בלימה"}</button>}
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
            <div className="board-row">
              {(Object.keys(TOOLS) as Tool[]).map((t) => <button key={t} type="button" aria-pressed={t === tool} onClick={() => setTool(t)}>{TOOLS[t]}</button>)}
            </div>
            <div className="board-row">
              {(Object.keys(COLORS) as Color[]).map((c) => <button key={c} type="button" className="board-color" aria-label={COLOR_NAMES[c]} aria-pressed={c === color} onClick={() => { setColor(c); if (tool === "eraser") setTool("pen"); }}><span style={{ background: COLORS[c] }} /></button>)}
            </div>
          </>
        ) : (
          <div className="board-shelf">
            {tab === "place" && (Object.keys(PLACES) as Place[]).map((p) => (
              <button key={p} type="button" aria-pressed={p === board.place} onClick={() => apply({ ...board, place: p })}>
                <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><Ground place={p} /></svg>{PLACES[p]}
              </button>
            ))}
            {tab === "thing" && (Object.keys(THINGS) as Thing[]).map((t) => (
              <button key={t} type="button" onClick={() => put(t)}>
                <svg viewBox="-85 -85 170 170" aria-hidden="true"><g transform={`scale(${72 / Math.max(reach(t), 32)})`}><Picture what={t} state={0} /></g></svg>{THINGS[t].name}
              </button>
            ))}
            {tab === "sign" && Object.entries(SIGNS).sort(([a], [b]) => ORDER.indexOf(a) - ORDER.indexOf(b)).map(([n, name]) => (
              <button key={n} type="button" onClick={() => isSign(`sign_${n}`) && put(`sign_${n}`)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/board/${n}.webp`} alt="" loading="lazy" width={56} height={56} />{name}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// An object with numbers as names is sorted by number: this puts the signs of right of way first.
const ORDER = ["302", "301", "303", "306", "402", "309", "307", "428", "429", "431", "420", "432", "433", "626", "426", "203", "206", "207", "201", "202", "214", "122", "121", "114", "135", "129", "133", "102", "103", "141", "144"];
