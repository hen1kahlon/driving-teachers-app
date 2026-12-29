// The drawings of the board, seen from above. Israel drives on the right: up is the right half of the road.
// Only signs and lights are seen from the front, on a pole, so they can always be read.
import { memo } from "react";
import type { Item, Place, Thing } from "@/lib/board/board";
import { BRAKES, H, isSign, KERB_HALF, ONE_WAY, W } from "@/lib/board/board";

// The roads go on past the board, so on a full screen of any shape they reach the edge.
const TOP = -600, END = H + 600, LEFT = -900, RIGHT = W + 900;
const LINE = "#f1f3f4", YELLOW = "#f2c230", KERB = "#b9bdc1";

// Grains of asphalt and blades of grass. The same ones every time, so the server and the phone draw the same.
let seed = 7;
const rand = (max: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.round((seed / 2147483648) * max * 10) / 10; };
const grains = (n: number, size: number, d: () => string) => Array.from({ length: n }, () => `M${rand(size)} ${rand(size)}${d()}`).join("");
const DARK = grains(110, 90, () => "h1.4"), PALE = grains(90, 90, () => "h1.2"), BLADES = grains(70, 120, () => `l${rand(3)} -${2 + rand(3)}`), TUFTS = grains(60, 120, () => `l-${rand(3)} -${2 + rand(4)}`);

/** Patterns and shades that all the drawings share. Once on the page. */
export function Defs() {
  const across = { x1: 0, y1: 0, x2: 1, y2: 0 };
  return (
    <svg className="board-defs" aria-hidden="true">
      <defs>
        <pattern id="b-asphalt" width={90} height={90} patternUnits="userSpaceOnUse"><rect width={90} height={90} fill="#4a4e54" /><path d={DARK} stroke="#3b3f44" strokeWidth={1.4} /><path d={PALE} stroke="#5d6268" strokeWidth={1.1} /></pattern>
        <pattern id="b-grass" width={120} height={120} patternUnits="userSpaceOnUse"><rect width={120} height={120} fill="#6c9455" /><circle cx={34} cy={40} r={26} fill="#739c5b" /><circle cx={92} cy={88} r={24} fill="#668d50" /><path d={BLADES} stroke="#5a7f46" strokeWidth={1.3} /><path d={TUFTS} stroke="#86ad6c" strokeWidth={1.1} /></pattern>
        <pattern id="b-walk" width={24} height={16} patternUnits="userSpaceOnUse"><rect width={24} height={16} fill="#cdc9c2" /><path d="M0 0H24M0 8H24M0 0V8M12 8V16" stroke="#b3aea6" strokeWidth={1.2} /></pattern>
        <pattern id="b-ballast" width={90} height={90} patternUnits="userSpaceOnUse"><rect width={90} height={90} fill="#8d867c" /><path d={DARK} stroke="#6b655d" strokeWidth={3} /><path d={PALE} stroke="#aea79c" strokeWidth={3} /></pattern>
        <linearGradient id="b-body" {...across}><stop offset="0" stopColor="#000" stopOpacity={0.42} /><stop offset="0.16" stopColor="#fff" stopOpacity={0.22} /><stop offset="0.5" stopColor="#fff" stopOpacity={0.1} /><stop offset="0.84" stopColor="#fff" stopOpacity={0.16} /><stop offset="1" stopColor="#000" stopOpacity={0.46} /></linearGradient>
        <linearGradient id="b-roof" x1={0} y1={0} x2={1} y2={1}><stop offset="0" stopColor="#fff" stopOpacity={0.42} /><stop offset="0.55" stopColor="#fff" stopOpacity={0.05} /><stop offset="1" stopColor="#000" stopOpacity={0.2} /></linearGradient>
        <linearGradient id="b-glass" x1={0} y1={0} x2={1} y2={1}><stop offset="0" stopColor="#5f7486" /><stop offset="0.45" stopColor="#26323d" /><stop offset="1" stopColor="#141b22" /></linearGradient>
        <linearGradient id="b-pole" {...across}><stop offset="0" stopColor="#7d858c" /><stop offset="0.4" stopColor="#e4e8eb" /><stop offset="1" stopColor="#6b7278" /></linearGradient>
        <linearGradient id="b-case" {...across}><stop offset="0" stopColor="#15181b" /><stop offset="0.45" stopColor="#363c42" /><stop offset="1" stopColor="#101214" /></linearGradient>
        <radialGradient id="b-tree"><stop offset="0" stopColor="#7fb061" /><stop offset="0.65" stopColor="#4d7f3c" /><stop offset="1" stopColor="#3a662e" /></radialGradient>
        <radialGradient id="b-helmet" cx={0.35} cy={0.3}><stop offset="0" stopColor="#fff" stopOpacity={0.65} /><stop offset="0.6" stopColor="#fff" stopOpacity={0} /></radialGradient>
      </defs>
    </svg>
  );
}

// ---- Roads ----

const Box = ({ x, y, w, h, fill }: { x: number; y: number; w: number; h: number; fill: string }) => <rect x={x} y={y} width={w} height={h} fill={fill} />;
/** Asphalt of any shape, with a kerb and a pavement around it. */
const Paved = ({ d, walk = true }: { d: string; walk?: boolean }) => (
  <>
    {walk && <path d={d} fill="none" stroke="#0002" strokeWidth={62} strokeLinejoin="round" />}
    {walk && <path d={d} fill="none" stroke="url(#b-walk)" strokeWidth={56} strokeLinejoin="round" />}
    {walk && <path d={d} fill="none" stroke="#8f9499" strokeWidth={13} strokeLinejoin="round" />}
    {walk && <path d={d} fill="none" stroke={KERB} strokeWidth={10} strokeLinejoin="round" />}
    <path d={d} fill="url(#b-asphalt)" />
    {walk && <path d={d} fill="none" stroke="#0004" strokeWidth={3} />}
  </>
);
const Mark = ({ d, w = 4, dash, color = LINE }: { d: string; w?: number; dash?: string; color?: string }) => <path d={d} fill="none" stroke={color} strokeWidth={w} strokeDasharray={dash} opacity={0.93} />;
const DASH = "24 22";
/** The painted stripes of a crossing, or of a painted island. */
const Zebra = ({ x, y, n }: { x: number; y: number; n: number }) => <Mark d={Array.from({ length: n }, (_, i) => `M${x + i * 26} ${y}v66`).join("")} w={14} />;
const Tree = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <circle cx={r * 0.22} cy={r * 0.28} r={r} fill="#0003" />
    <circle r={r} fill="url(#b-tree)" />
    {[[-0.3, -0.35, 0.42], [0.35, -0.15, 0.36], [-0.1, 0.35, 0.4]].map(([a, b, c]) => <circle key={a} cx={a * r} cy={b * r} r={c * r} fill="#8fc06f" opacity={0.35} />)}
  </g>
);
const TREES: [number, number, number][] = [[24, 34, 30], [580, 44, 26], [22, 694, 27], [576, 700, 30], [-70, 160, 36], [-150, 600, 40], [680, 210, 38], [760, 620, 34], [-260, 60, 34], [880, 60, 40], [90, -80, 34], [520, -120, 38], [80, 830, 36], [530, 860, 32]];

const straight = (l: number, r: number) => `M${l} ${TOP}V${END}H${r}V${TOP}Z`;
const CROSS = `M220 ${TOP}V259Q220 295 184 295H${LEFT}V455H184Q220 455 220 491V${END}H380V491Q380 455 416 455H${RIGHT}V295H416Q380 295 380 259V${TOP}Z`;
const TEE = `M${LEFT} 295H${RIGHT}V455H416Q380 455 380 491V${END}H220V491Q220 455 184 455H${LEFT}Z`;
// A quarter of the roundabout, four times around: the edge of the road, a soft corner, the circle, and again.
// `half` is half the road, `r` the circle, and `soft` the corner between them.
const far = 1300, quarter = (half: number, r: number, soft: number) => (a: number) => {
  const in_ = half + soft, up = Math.sqrt((r + soft) ** 2 - in_ ** 2), k = r / (r + soft);
  const c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180);
  const p = (x: number, y: number) => `${(300 + x * c - y * s).toFixed(1)} ${(375 + x * s + y * c).toFixed(1)}`;
  return `L${p(half, -far)}L${p(half, -up)}A${soft} ${soft} 0 0 0 ${p(in_ * k, -up * k)}A${r} ${r} 0 0 1 ${p(up * k, -in_ * k)}A${soft} ${soft} 0 0 0 ${p(up, -half)}L${p(far, -half)}`;
};
const ROUND = `M220 ${375 - far}${[0, 90, 180, 270].map(quarter(80, 172, 40)).join("")}Z`, ROUND_TWO = `M192 ${375 - far}${[0, 90, 180, 270].map(quarter(108, 195, 30)).join("")}Z`;
const center = (from: number, to: number) => `M300 ${from}V${to}`;

/** A junction where one of the roads, or both, are one-way: no line in the middle, a stop line over all of the road, and arrows. */
const oneWay = (place: Place) => function OneWay() {
  const { up, across: side } = ONE_WAY[place]!;
  const pointer = (x: number, y: number, turn: number) => <path key={`${x} ${y}`} transform={`translate(${x} ${y}) rotate(${turn})`} d="M-3.5 34V-8H-13L0 -36L13 -8H3.5V34Z" fill={LINE} opacity={0.93} />;
  return (
    <>
      <Paved d={CROSS} />
      {up === undefined ? <><Mark d={`${center(TOP, 160)}M300 590V${END}`} dash={DASH} /><Mark d="M300 160V256M300 494V590" /><Mark d="M304 497H378M222 253H296" w={9} /></>
        : <><Mark d="M222 497H378" w={9} />{[610, 190, 60].map((y) => pointer(300, y, 0))}</>}
      {side === undefined ? <><Mark d={`M${LEFT} 375H60M540 375H${RIGHT}`} dash={DASH} /><Mark d="M60 375H181M419 375H540" /><Mark d="M178 379V453M422 297V371" w={9} /></>
        : <><Mark d="M422 297V453" w={9} />{[545, 110].map((x) => pointer(x, 375, 270))}</>}
    </>
  );
};

/** One-way roads of two lanes. The marks before the line: the left lane turns left, and from the right lane left or straight. */
const TwoLeft = () => {
  const head = (x: number, y: number, turn: number) => <path transform={`translate(${x} ${y}) rotate(${turn})`} d="M0 -14L11 6H-11Z" fill={LINE} opacity={0.93} />;
  const left = (x: number, y: number) => <g key={x}><path d={`M${x} ${y + 44}V${y + 12}Q${x} ${y} ${x - 12} ${y}`} fill="none" stroke={LINE} strokeWidth={6} opacity={0.93} />{head(x - 17, y, 270)}</g>;
  const ahead = (x: number, y: number, turn: number) => <g key={`${x} ${y}`} transform={`translate(${x} ${y}) rotate(${turn})`}><path d="M0 34V-20" stroke={LINE} strokeWidth={6} opacity={0.93} />{head(0, -26, 0)}</g>;
  return (
    <>
      <Paved d={CROSS} />
      <Mark d={`${center(TOP, 170)}M300 600V${END}M${LEFT} 375H170M550 375H${RIGHT}`} dash={DASH} />
      <Mark d="M300 170V256M300 501V600M170 375H181M426 375H550" />
      <Mark d="M222 497H378M422 297V453" w={9} />
      {left(260, 525)}{left(340, 525)}<path d="M340 545V508" stroke={LINE} strokeWidth={6} opacity={0.93} />{head(340, 512, 0)}
      {[260, 340].map((x) => ahead(x, 110, 0))}{[335, 415].flatMap((y) => [ahead(90, y, 270), ahead(490, y, 270)])}
    </>
  );
};

const GROUND: Record<Place, () => React.ReactNode> = {
  empty: () => <Box x={LEFT} y={TOP} w={RIGHT - LEFT} h={END - TOP} fill="#eef1f5" />,
  road: () => <><Paved d={straight(220, 380)} /><Mark d={center(TOP, END)} dash={DASH} /></>,
  lanes: () => (
    <>
      <Paved d={straight(140, 460)} />
      <Mark d={`M220 ${TOP}V${END}M380 ${TOP}V${END}`} dash={DASH} />
      <Mark d={`M296 ${TOP}V${END}M304 ${TOP}V${END}`} />
    </>
  ),
  highway: () => (
    <>
      <Box x={96} y={TOP} w={408} h={END - TOP} fill="#8b8a70" />
      <Paved d={straight(130, 470)} walk={false} />
      <Mark d={`M146 ${TOP}V${END}`} />
      <Mark d={`M225 ${TOP}V${END}M305 ${TOP}V${END}`} dash="34 34" />
      <Mark d={`M385 ${TOP}V${END}`} w={5} color={YELLOW} />
      {[112, 488].map((x) => <g key={x}><path d={`M${x} ${TOP}V${END}`} stroke="#0004" strokeWidth={9} transform="translate(3 0)" /><path d={`M${x} ${TOP}V${END}`} stroke="#c9ced2" strokeWidth={7} /><path d={`M${x} ${TOP}V${END}`} stroke="#8d949a" strokeWidth={2} /><path d={`M${x} ${TOP}V${END}`} stroke="#6d747a" strokeWidth={11} strokeDasharray="5 55" /></g>)}
    </>
  ),
  junction: () => (
    <>
      <Paved d={CROSS} />
      <Mark d={`${center(TOP, 160)}M300 590V${END}M${LEFT} 375H60M540 375H${RIGHT}`} dash={DASH} />
      <Mark d="M300 160V256M300 494V590M60 375H181M419 375H540" />
      <Mark d="M304 497H378M222 253H296M178 379V453M422 297V371" w={9} />
    </>
  ),
  two_one: oneWay("two_one"), one_two: oneWay("one_two"), one_one: oneWay("one_one"), two_left: TwoLeft,
  tee: () => (
    <>
      <Paved d={TEE} />
      <Mark d={`M${LEFT} 375H${RIGHT}M300 590V${END}`} dash={DASH} />
      <Mark d="M300 494V590" />
      <Mark d="M304 497H378" w={9} />
    </>
  ),
  roundabout: () => (
    <>
      <Paved d={ROUND} />
      {[0, 90, 180, 270].map((a) => (
        <g key={a} transform={`rotate(${a} 300 375)`}>
          <Mark d={`M300 640V${END}`} dash={DASH} />
          <path d="M300 640L288 566Q300 556 312 566Z" fill="url(#b-walk)" stroke={KERB} strokeWidth={5} strokeLinejoin="round" />
          <Mark d="M316 556H378" w={8} dash="12 7" />
        </g>
      ))}
      <circle cx={303} cy={379} r={82} fill="#0003" />
      <circle cx={300} cy={375} r={80} fill="url(#b-walk)" stroke={KERB} strokeWidth={6} />
      <circle cx={300} cy={375} r={62} fill="url(#b-grass)" stroke="#9aa09c" strokeWidth={4} />
      <Tree x={300} y={372} r={27} /><Tree x={272} y={396} r={13} /><Tree x={330} y={398} r={14} />
    </>
  ),
  // No arrows on the road: with them, the marks decide who goes where.
  ring_two: () => (
    <>
      <Paved d={ROUND_TWO} />
      <circle cx={300} cy={375} r={141} fill="none" stroke={LINE} strokeWidth={4} strokeDasharray="20 16.9" opacity={0.93} />
      {[0, 90, 180, 270].map((a) => (
        <g key={a} transform={`rotate(${a} 300 375)`}>
          <Mark d={`M297 604V${END}M303 604V${END}`} w={3} />
          <Mark d={`M246 598V${END}M354 598V${END}`} dash={DASH} />
          <path d="M300 606L293 578Q300 570 307 578Z" fill="url(#b-walk)" stroke={KERB} strokeWidth={4} strokeLinejoin="round" />
          <Mark d="M312 580H406" w={8} dash="12 7" />
        </g>
      ))}
      <circle cx={303} cy={379} r={85} fill="#0003" />
      <circle cx={300} cy={375} r={83} fill="url(#b-walk)" stroke={KERB} strokeWidth={6} />
      <circle cx={300} cy={375} r={65} fill="url(#b-grass)" stroke="#9aa09c" strokeWidth={4} />
      <Tree x={300} y={372} r={27} /><Tree x={272} y={396} r={13} /><Tree x={330} y={398} r={14} />
    </>
  ),
  crosswalk: () => (
    <>
      <Paved d={straight(220, 380)} />
      <Mark d={`${center(TOP, 180)}M300 530V${END}`} dash={DASH} />
      <Mark d="M300 180V290M300 420V530" />
      <Zebra x={235} y={322} n={6} />
      <Mark d="M304 424H378M222 286H296" w={9} />
      {[194, 382].map((x) => <g key={x} fill={YELLOW}><Box x={x} y={320} w={24} h={70} fill="#e2c15a" /><path d={Array.from({ length: 24 }, (_, i) => `M${x + 3 + (i % 3) * 8} ${325 + Math.floor(i / 3) * 8.5}h4`).join("")} stroke="#b7943a" strokeWidth={4} /></g>)}
    </>
  ),
  parking: () => (
    <>
      <Paved d={straight(220, 456)} />
      <Mark d={center(TOP, END)} dash={DASH} />
      <Mark d={`M384 ${TOP}V${END}${Array.from({ length: 16 }, (_, i) => `M384 ${i * 120 - 540}H454`).join("")}`} />
    </>
  ),
  railway: () => (
    <>
      <Box x={LEFT} y={314} w={RIGHT - LEFT} h={102} fill="url(#b-ballast)" />
      <path d={Array.from({ length: 80 }, (_, i) => `M${LEFT + i * 30} 322v86`).join("")} stroke="#6a4f38" strokeWidth={12} />
      <Paved d={straight(220, 380)} />
      <Box x={192} y={328} w={216} h={74} fill="#3f4247" />
      {[340, 390].map((y) => <g key={y} fill="none"><path d={`M${LEFT} ${y + 3}H${RIGHT}`} stroke="#0005" strokeWidth={8} /><path d={`M${LEFT} ${y}H${RIGHT}`} stroke="#7f878d" strokeWidth={8} /><path d={`M${LEFT} ${y - 1}H${RIGHT}`} stroke="#dfe4e7" strokeWidth={3} /></g>)}
      <Mark d={`${center(TOP, 170)}M300 560V${END}`} dash={DASH} />
      <Mark d="M300 170V276M300 454V560" />
      <Mark d="M304 458H378M222 272H296" w={9} />
    </>
  ),
};

export const Ground = memo(function Ground({ place }: { place: Place }) {
  return <><Box x={LEFT} y={TOP} w={RIGHT - LEFT} h={END - TOP} fill="url(#b-grass)" />{place !== "empty" && TREES.map(([x, y, r]) => <Tree key={`${x}${y}`} x={x} y={y} r={r} />)}{GROUND[place]()}</>;
});

// ---- Vehicles ----

/** Paint with light on it: the colour, and over it the shade of the sides. */
const Paint = ({ d, color, shade = "b-body" }: { d: string; color: string; shade?: string }) => <><path d={d} fill={color} /><path d={d} fill={`url(#${shade})`} stroke="#0006" strokeWidth={0.8} /></>;
const both = (d: React.ReactNode) => <>{d}<g transform="scale(-1 1)">{d}</g></>;
const RED = "#ff2d2d";

/** State: 0 plain, 1 signals right, 2 signals left, 3 brakes. While it drives it can brake and signal together. */
const lit = (state: number) => ({ brakes: state === 3 || state >= BRAKES, signal: state % BRAKES === 3 ? 0 : state % BRAKES });
const Blinker = ({ side, x, ys }: { side: number; x: number; ys: number[] }) => side > 0 && (
  <g className="board-blink" transform={`scale(${side === 1 ? 1 : -1} 1)`}>{ys.map((y) => <g key={y} fill="#ff9d1c"><circle cx={x} cy={y} r={11} opacity={0.4} /><circle cx={x} cy={y} r={5.5} /></g>)}</g>
);

/** Lights and shadow of everything with four wheels. */
function Vehicle({ w, l, state, children }: { w: number; l: number; state: number; children: React.ReactNode }) {
  const x = w / 2, y = l / 2, { brakes: on, signal } = lit(state);
  return (
    <>
      <rect x={-x - 4} y={-y - 3} width={w + 8} height={l + 8} rx={13} fill="#0002" /><rect x={-x - 2} y={-y} width={w + 4} height={l + 3} rx={11} fill="#0004" />
      {both(<><rect x={x - 4} y={-y + 10} width={5} height={15} rx={2} fill="#0d0f11" /><rect x={x - 4} y={y - 25} width={5} height={15} rx={2} fill="#0d0f11" /></>)}
      {children}
      {both(<>
        <path d={`M${x - 3} ${-y + 9}Q${x - 5} ${-y + 3} ${x - 13} ${-y + 1.5}L${x - 12} ${-y + 5}Q${x - 6} ${-y + 6} ${x - 3} ${-y + 9}Z`} fill="#fffbe6" stroke="#0005" strokeWidth={0.6} />
        <path d={`M${x - 2} ${y - 7}Q${x - 4} ${y - 2} ${x - 13} ${y - 1}L${x - 12} ${y - 4}Q${x - 6} ${y - 5} ${x - 2} ${y - 7}Z`} fill={on ? RED : "#a01818"} stroke={on ? RED : "#0005"} strokeWidth={on ? 3 : 0.6} />
      </>)}
      {on && <><ellipse cx={-x + 8} cy={y + 3} rx={11} ry={6} fill={RED} opacity={0.4} /><ellipse cx={x - 8} cy={y + 3} rx={11} ry={6} fill={RED} opacity={0.4} /></>}
      <Blinker side={signal} x={x - 2} ys={[-y + 5, y - 5]} />
    </>
  );
}

const BODY = "M0 -40C10 -40 16 -38.5 18 -31C19.6 -25 19.4 -12 19.4 0C19.4 14 19.6 26 18.5 33C17 39 10 40 0 40C-10 40 -17 39 -18.5 33C-19.6 26 -19.4 14 -19.4 0C-19.4 -12 -19.6 -25 -18 -31C-16 -38.5 -10 -40 0 -40Z";
const Car = ({ color, state }: { color: string; state: number }) => (
  <Vehicle w={39} l={80} state={state}>
    {both(<path d="M18 -11L24 -9Q25.5 -6 23 -5L18 -6Z" fill={color} stroke="#0006" strokeWidth={0.8} />)}
    <Paint d={BODY} color={color} />
    {both(<path d="M10 -37Q12.5 -28 12.5 -17" fill="none" stroke="#0003" strokeWidth={1.1} />)}
    <path d="M-15.5 -12Q0 -20 15.5 -12L16.5 4L16 20L13.5 29Q0 33 -13.5 29L-16 20L-16.5 4Z" fill="url(#b-glass)" />
    <path d="M-12.5 -2.5Q0 -6.5 12.5 -2.5L13.4 9L12.3 19.5Q0 22.5 -12.3 19.5L-13.4 9Z" fill={color} /><path d="M-12.5 -2.5Q0 -6.5 12.5 -2.5L13.4 9L12.3 19.5Q0 22.5 -12.3 19.5L-13.4 9Z" fill="url(#b-roof)" />
    {both(<path d="M12.5 -2.5L15.5 -12M12.3 19.5L13.8 29M13.4 8.5H17" stroke={color} strokeWidth={2.2} />)}
    <path d="M-10 -14.5L-4 -16L-8 -5.5L-11 -4.5Z" fill="#fff" opacity={0.22} />
    <path d="M-11 34Q0 36 11 34" fill="none" stroke="#0004" strokeWidth={1.1} />
  </Vehicle>
);
const slab = (w: number, y: number, h: number, r: number) => `M${-w / 2 + r} ${y}H${w / 2 - r}Q${w / 2} ${y} ${w / 2} ${y + r}V${y + h - r}Q${w / 2} ${y + h} ${w / 2 - r} ${y + h}H${-w / 2 + r}Q${-w / 2} ${y + h} ${-w / 2} ${y + h - r}V${y + r}Q${-w / 2} ${y} ${-w / 2 + r} ${y}Z`;
const Mirrors = ({ x, y }: { x: number; y: number }) => both(<path d={`M${x} ${y}L${x + 6} ${y - 4}V${y + 4}L${x} ${y + 4}Z`} fill="#23282d" />);
/** Head, shoulders and arms on the handlebars. */
const Rider = ({ color, helmet }: { color: string; helmet: string }) => (
  <>
    {both(<path d="M8 5Q15 -2 12.5 -12" fill="none" stroke={color} strokeWidth={5} strokeLinecap="round" />)}
    <Paint d="M-11 4Q-9 -1 0 -1Q9 -1 11 4Q11 13 0 14Q-11 13 -11 4Z" color={color} />
    <circle cy={3} r={7} fill={helmet} stroke="#0006" strokeWidth={0.8} /><path d="M-5.5 -0.5Q0 -5.5 5.5 -0.5Q0 1.5 -5.5 -0.5Z" fill="#10151a" /><circle cy={3} r={7} fill="url(#b-helmet)" />
  </>
);

// ---- On a pole ----

/** Stands up straight and never upside down. The mark at its foot, and how narrow it looks, tell which drivers it is for. */
function Pole({ angle, children }: { angle: number; children: React.ReactNode }) {
  return (
    <>
      <g transform={`translate(0 42) rotate(${angle})`}>
        <path d="M-6 6L-19 34Q0 42 19 34L6 6Z" fill="#fff" opacity={0.4} />
        <path d="M-9 25L0 15L9 25" fill="none" stroke="#1a5fd0" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <ellipse cx={5} cy={44} rx={13} ry={5} fill="#0003" />
      <ellipse cy={43} rx={10} ry={5} fill="#6f767c" /><ellipse cy={41.5} rx={10} ry={4.5} fill="#a9b0b5" />
      <rect x={-2.75} y={-30} width={5.5} height={72} fill="url(#b-pole)" />
      <g transform={`scale(${(0.74 + 0.26 * Math.abs(Math.cos((angle * Math.PI) / 180))).toFixed(3)} 1)`}>{children}</g>
    </>
  );
}

const LAMP = { red: "#ff3b30", yellow: "#ffc51f", green: "#22d15a" } as const;
type Lamp = keyof typeof LAMP;
/** For every state of the light: which lamps are on, and whether they blink. The colours are signs 701 to 706 of the official board. */
const LIT: { on: Lamp[]; how?: string }[] = [{ on: ["red"] }, { on: ["red", "yellow"] }, { on: ["green"] }, { on: ["yellow"] }, { on: ["green"], how: "board-blink lamp" }, { on: ["yellow"], how: "board-blink lamp" }];
function Bulb({ y, lamp, on, how = "", children }: { y: number; lamp: Lamp; on: boolean; how?: string; children?: React.ReactNode }) {
  return (
    <g transform={`translate(0 ${y})`}>
      <circle r={9.5} fill="#1d2125" stroke="#000" strokeWidth={1} />
      {children && !on && <g stroke="#4a5056" fill="#4a5056">{children}</g>}
      {on && <g className={how}>
        <circle r={14} fill={LAMP[lamp]} opacity={0.28} />
        {children ? <><circle r={9.5} fill="#0b0d0e" /><g stroke={LAMP[lamp]} fill={LAMP[lamp]}>{children}</g></> : <><circle r={9} fill={LAMP[lamp]} /><circle cx={-3} cy={-3} r={3} fill="#fff" opacity={0.45} /></>}
      </g>}
      <path d="M-10 -2A10 10 0 0 1 10 -2" fill="none" stroke="#000" strokeWidth={2.5} />
    </g>
  );
}
// The figures of signs 718, 719 and 707.
const STANDS = <><circle cy={-5.5} r={1.8} stroke="none" /><path d="M0 -2.5V2M-2.8 -2V1.5M2.8 -2V1.5M-1.2 1V7M1.2 1V7M-2.5 -2H2.5" fill="none" strokeWidth={1.9} strokeLinecap="round" /></>;
const WALKS = <><circle cx={0.5} cy={-5.8} r={1.8} stroke="none" /><path d="M0 -3L-0.5 1.5L-3.5 7M-0.5 1.5L2.5 3.5L3 7M0 -2.8L-3.2 -0.5L-3.5 1.5M0 -2.8L2.5 0L4 0.5" fill="none" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" /></>;
const Case = ({ y, h, w = 27 }: { y: number; h: number; w?: number }) => <rect x={-w / 2} y={y} width={w} height={h} rx={6} fill="url(#b-case)" stroke="#e8ebed" strokeWidth={1.5} />;

// ---- On the road ----

/** Painted stones: a kerb along a line, white and another colour in turn. */
const Stones = ({ d, color, w = 9, step = 16 }: { d: string; color: string; w?: number; step?: number }) => (
  <g fill="none" strokeLinejoin="round"><path d={d} stroke="#0005" strokeWidth={w + 3} /><path d={d} stroke="#fbfbfa" strokeWidth={w} /><path d={d} stroke={color} strokeWidth={w} strokeDasharray={`${step} ${step}`} /></g>
);
/** The road is on the left of it. */
const Kerb = ({ color, state }: { color: string; state: number }) => {
  const h = KERB_HALF[state];
  return <><rect x={-24} y={-h} width={48} height={2 * h} fill="transparent" /><rect x={-7} y={-h} width={23} height={2 * h} fill="url(#b-walk)" stroke="#0002" /><Stones d={`M-7 ${-h}V${h}`} color={color} /></>;
};
const LONG = "M-11 -44Q-11 -58 0 -58Q11 -58 11 -44V44Q11 58 0 58Q-11 58 -11 44Z", TRIANGLE = "M-7 -40Q0 -52 7 -40L40 28Q44 40 32 40H-32Q-44 40 -40 28Z";
const ISLANDS = [LONG, TRIANGLE].map((d) => <g key={d}><Stones d={d} color="#17191b" w={8} step={11} /><path d={d} fill="url(#b-walk)" /></g>);
ISLANDS.push(<g key="painted"><rect x={-26} y={-60} width={52} height={120} fill="transparent" /><path d="M0 -58L17 -24V24L0 58L-17 24V-24Z" fill="none" stroke={LINE} strokeWidth={4} strokeLinejoin="round" /><path d="M-16 -14L10 -36M-16 6L16 -20M-16 26L16 0M-9 42L16 20" stroke={LINE} strokeWidth={6} /></g>);

const DRAW: Record<Thing, (state: number) => React.ReactNode> = {
  car_blue: (s) => <Car color="#1f57c3" state={s} />,
  car_red: (s) => <Car color="#c2201f" state={s} />,
  car_white: (s) => <Car color="#f3f5f7" state={s} />,
  car_yellow: (s) => <Car color="#efb914" state={s} />,
  bus: (s) => (
    <Vehicle w={50} l={156} state={s}>
      <Mirrors x={24} y={-68} />
      <Paint d={slab(50, -78, 156, 8)} color="#1c8a4c" />
      <path d="M-22 -73Q0 -78 22 -73L20 -62Q0 -66 -20 -62Z" fill="url(#b-glass)" /><path d="M-19 71H19V75H-19Z" fill="url(#b-glass)" />
      <path d={slab(40, -58, 124, 5)} fill="#fff" opacity={0.88} /><path d={slab(40, -58, 124, 5)} fill="url(#b-roof)" />
      {[-44, 18].map((y) => <g key={y}><rect x={-13} y={y} width={26} height={30} rx={3} fill="#d5dadd" stroke="#0004" /><path d={`M-9 ${y + 6}H9M-9 ${y + 12}H9M-9 ${y + 18}H9M-9 ${y + 24}H9`} stroke="#8b9399" strokeWidth={2} /></g>)}
      <rect x={-8} y={-6} width={16} height={14} rx={2} fill="#aeb6bb" stroke="#0004" />
    </Vehicle>
  ),
  truck: (s) => (
    <Vehicle w={50} l={144} state={s}>
      <Mirrors x={23} y={-58} />
      <rect x={-15} y={-40} width={30} height={14} fill="#1b1e21" />
      <Paint d={slab(46, -72, 36, 8)} color="#a3281e" />
      <path d="M-20 -65Q0 -71 20 -65L18 -54Q0 -58 -18 -54Z" fill="url(#b-glass)" /><path d="M-15 -48H15V-42H-15Z" fill="#fff" opacity={0.18} />
      <Paint d={slab(50, -30, 102, 3)} color="#e9ecee" />
      <path d={Array.from({ length: 7 }, (_, i) => `M-24 ${-17 + i * 13}H24`).join("")} stroke="#0002" strokeWidth={1.5} />
    </Vehicle>
  ),
  emergency: (s) => (
    <Vehicle w={44} l={94} state={s}>
      <Mirrors x={20} y={-22} />
      <Paint d={slab(44, -47, 94, 11)} color="#f6f8f9" />
      <path d="M-18 -26Q0 -34 18 -26L16 -14Q0 -18 -16 -14Z" fill="url(#b-glass)" /><path d="M-15 40H15V44H-15Z" fill="url(#b-glass)" />
      <path d="M-22 -8V36M22 -8V36" stroke="#d3211f" strokeWidth={6} />
      <rect x={-19} y={-10} width={38} height={9} rx={3} fill="#22272b" /><rect x={-17} y={-8.5} width={14} height={6} rx={2} fill="#ff3434" className="board-blink" /><rect x={3} y={-8.5} width={14} height={6} rx={2} fill="#2f7bff" className="board-blink" />
      <rect x={-13} y={5} width={26} height={27} rx={3} fill="#dfe4e7" stroke="#0004" /><path d="M-9 11H9M-9 18.5H9M-9 26H9" stroke="#9aa2a8" strokeWidth={2} />
    </Vehicle>
  ),
  motorcycle: (s) => (
    <>
      <rect x={-8} y={-32} width={18} height={68} rx={9} fill="#0003" />
      <rect x={-3.5} y={-34} width={7} height={18} rx={3.5} fill="#111417" /><rect x={-4} y={15} width={8} height={19} rx={4} fill="#111417" />
      <Paint d="M-5 -22Q0 -28 5 -22L8 -8L5 8L6 24Q0 30 -6 24L-5 8L-8 -8Z" color="#c2201f" /><path d="M-3 -25Q0 -27 3 -25L2 -22H-2Z" fill="#fffbe6" />
      <path d="M-15 -13Q0 -19 15 -13" fill="none" stroke="#23282d" strokeWidth={3.5} strokeLinecap="round" /><path d="M-3 26H3" stroke={lit(s).brakes ? "#ff2d2d" : "#a01818"} strokeWidth={lit(s).brakes ? 6 : 3} />
      <Rider color="#2b3540" helmet="#e6e9ec" />
      <Blinker side={lit(s).signal} x={9} ys={[-20, 24]} />
    </>
  ),
  bicycle: () => (
    <>
      <rect x={-6} y={-29} width={14} height={62} rx={7} fill="#0003" />
      <path d="M0 -31V-11M0 11V31" stroke="#111417" strokeWidth={3.5} strokeLinecap="round" /><path d="M0 -16V18" stroke="#0e7f9c" strokeWidth={3} />
      <path d="M-12.5 -12Q0 -16 12.5 -12" fill="none" stroke="#23282d" strokeWidth={2.5} strokeLinecap="round" />
      <Rider color="#0e8fb0" helmet="#f2c230" />
    </>
  ),
  person: () => (
    <>
      <ellipse cx={3} cy={4} rx={18} ry={11} fill="#0003" />
      <ellipse cx={6} cy={-8} rx={4} ry={7} fill="#1d232a" /><ellipse cx={-6} cy={8} rx={4} ry={7} fill="#1d232a" />
      {both(<path d="M13 0Q17 -3 15 -9" fill="none" stroke="#c98d63" strokeWidth={4} strokeLinecap="round" />)}
      <Paint d="M-17 0Q-16 -7 0 -7Q16 -7 17 0Q16 7 0 7Q-16 7 -17 0Z" color="#d9622b" />
      <circle r={7.5} fill="#4a2f20" /><path d="M-5 -5Q0 -9.5 5 -5Q0 -3 -5 -5Z" fill="#d9a27c" /><circle r={7.5} fill="url(#b-helmet)" opacity={0.4} />
    </>
  ),
  light: (s) => <><Case y={-54} h={70} />{(["red", "yellow", "green"] as const).map((c, i) => <Bulb key={c} y={-41 + i * 22} lamp={c} on={LIT[s].on.includes(c)} how={LIT[s].how} />)}</>,
  walk_light: (s) => <><Case y={-52} h={49} /><Bulb y={-39} lamp="red" on={s === 0}>{STANDS}</Bulb><Bulb y={-16} lamp="green" on={s === 1}>{WALKS}</Bulb></>,
  walk_flash: () => <><Case y={-52} h={42} w={42} /><g transform="translate(0 -31)"><circle r={17} fill="#5c4a12" /><g className="board-blink"><circle r={21} fill={LAMP.yellow} opacity={0.3} /><circle r={17} fill={LAMP.yellow} /></g><g transform="scale(1.7)" stroke="#111" fill="#111">{WALKS}</g></g></>,
  island: (s) => ISLANDS[s],
  kerb_blue: (s) => <Kerb color="#1d5fc4" state={s} />,
  kerb_red: (s) => <Kerb color="#d3211f" state={s} />,
  kerb_black: (s) => <Kerb color="#17191b" state={s} />,
};
const ON_POLE: string[] = ["light", "walk_light", "walk_flash"];

export const Picture = memo(function Picture({ what, state, angle = 0 }: Pick<Item, "what" | "state"> & { angle?: number }) {
  if (isSign(what)) return <Pole angle={angle}><image href={`/board/${what.slice(5)}.webp`} x={-30} y={-54} width={60} height={60} /></Pole>;
  const drawn = DRAW[what as Thing](state);
  return ON_POLE.includes(what) ? <Pole angle={angle}>{drawn}</Pole> : drawn;
});
