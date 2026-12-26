// The drawings of the board, seen from above. Israel drives on the right: up is the right half of the road.
import type { Item, Place, Thing } from "@/lib/board/board";
import { H, isSign, W } from "@/lib/board/board";

const ROAD = "#4b5563", GRASS = "#7bb661", WALK = "#d6d3d1", LINE = "#fff";
// The roads go on past the board, so on a full screen of any shape they reach the edge.
const TOP = -600, END = H + 600, LEFT = -900, RIGHT = W + 900;
const dash = { stroke: LINE, strokeWidth: 5, strokeDasharray: "26 20" };
const solid = { stroke: LINE, strokeWidth: 5 };
const Box = ({ x, y, w, h, fill = ROAD }: { x: number; y: number; w: number; h: number; fill?: string }) => <rect x={x} y={y} width={w} height={h} fill={fill} shapeRendering="crispEdges" />;

/** An up and down road of two lanes with a pavement on both sides, between two heights. */
const Street = ({ from = TOP, to = END }: { from?: number; to?: number }) => (
  <>
    <Box x={196} y={from} w={208} h={to - from} fill={WALK} />
    <Box x={220} y={from} w={160} h={to - from} />
    <line x1={300} x2={300} y1={from} y2={to} {...dash} />
  </>
);
const Across = ({ from = LEFT, to = RIGHT }: { from?: number; to?: number }) => (
  <>
    <Box x={from} y={271} w={to - from} h={208} fill={WALK} />
    <Box x={from} y={295} w={to - from} h={160} />
    <line x1={from} x2={to} y1={375} y2={375} {...dash} />
  </>
);

const GROUND: Record<Place, () => React.ReactNode> = {
  empty: () => <Box x={LEFT} y={TOP} w={RIGHT - LEFT} h={END - TOP} fill="#eef1f5" />,
  road: () => <Street />,
  lanes: () => (
    <>
      <Box x={116} y={TOP} w={368} h={END - TOP} fill={WALK} />
      <Box x={140} y={TOP} w={320} h={END - TOP} />
      {[220, 380].map((x) => <line key={x} x1={x} x2={x} y1={TOP} y2={END} {...dash} />)}
      {[295, 305].map((x) => <line key={x} x1={x} x2={x} y1={TOP} y2={END} {...solid} strokeWidth={4} />)}
    </>
  ),
  highway: () => (
    <>
      <Box x={130} y={TOP} w={340} h={END - TOP} />
      <line x1={145} x2={145} y1={TOP} y2={END} {...solid} />
      {[225, 305].map((x) => <line key={x} x1={x} x2={x} y1={TOP} y2={END} {...dash} />)}
      <line x1={385} x2={385} y1={TOP} y2={END} stroke="#facc15" strokeWidth={6} />
    </>
  ),
  junction: () => (
    <>
      <Street /><Across />
      <Box x={220} y={271} w={160} h={208} /><Box x={196} y={295} w={208} h={160} />
      <path d="M304 465H380M220 285H296M210 379V455M390 295V371" stroke={LINE} strokeWidth={9} />
    </>
  ),
  tee: () => (
    <>
      <Street from={375} /><Across />
      <Box x={220} y={377} w={160} h={102} />
      <line x1={LEFT} x2={RIGHT} y1={375} y2={375} {...dash} />
      <path d="M304 465H380" stroke={LINE} strokeWidth={9} />
    </>
  ),
  roundabout: () => (
    <>
      <Street /><Across />
      <circle cx={300} cy={375} r={194} fill={WALK} />
      <Box x={220} y={150} w={160} h={450} /><Box x={75} y={295} w={450} h={160} />
      <circle cx={300} cy={375} r={172} fill={ROAD} />
      <circle cx={300} cy={375} r={74} fill={GRASS} stroke={WALK} strokeWidth={12} />
      {[0, 90, 180, 270].map((a) => <path key={a} d="M304 552H380" stroke={LINE} strokeWidth={9} strokeDasharray="14 9" transform={`rotate(${a} 300 375)`} />)}
    </>
  ),
  crosswalk: () => (
    <>
      <Street />
      <Box x={220} y={300} w={160} h={110} />
      {[228, 256, 284, 312, 340].map((x) => <Box key={x} x={x} y={322} w={16} h={66} fill={LINE} />)}
      <path d="M304 420H380M220 290H296" stroke={LINE} strokeWidth={9} />
    </>
  ),
  parking: () => (
    <>
      <Box x={196} y={TOP} w={284} h={END - TOP} fill={WALK} />
      <Box x={220} y={TOP} w={236} h={END - TOP} />
      <line x1={300} x2={300} y1={TOP} y2={END} {...dash} />
      <path d={`M384 ${TOP}V${END}${Array.from({ length: 16 }, (_, i) => i * 120 - 540).map((y) => `M384 ${y}H456`).join("")}`} stroke={LINE} strokeWidth={4} />
    </>
  ),
  railway: () => (
    <>
      <Street />
      {Array.from({ length: 80 }, (_, i) => <Box key={i} x={LEFT + i * 30} y={322} w={12} h={86} fill="#7c5a3a" />)}
      <path d={`M${LEFT} 340H${RIGHT}M${LEFT} 390H${RIGHT}`} stroke="#9ca3af" strokeWidth={8} />
      <path d="M304 450H380M220 280H296" stroke={LINE} strokeWidth={9} />
    </>
  ),
};

export function Ground({ place }: { place: Place }) {
  return <><Box x={LEFT} y={TOP} w={RIGHT - LEFT} h={END - TOP} fill={GRASS} />{GROUND[place]()}</>;
}

const LIGHT = "#fef9c3", GLASS = "#dbeafe", BLINK = "#fb923c";

/** Everything with four wheels. State: 0 plain, 1 signals right, 2 signals left, 3 brakes. */
function Vehicle({ w, l, color, state, children }: { w: number; l: number; color: string; state: number; children?: React.ReactNode }) {
  const x = -w / 2, y = -l / 2, side = state === 1 ? w / 2 - 7 : -w / 2 - 4;
  return (
    <>
      <rect x={x + 1} y={y + 4} width={w + 3} height={l} rx={9} fill="#0004" />
      {[y + 11, -y - 27].map((wy) => [x - 3, -x - 3].map((wx) => <rect key={`${wx}${wy}`} x={wx} y={wy} width={6} height={16} rx={2} fill="#111827" />))}
      <rect x={x} y={y} width={w} height={l} rx={9} fill={color} stroke="#0003" />
      {children}
      {[x + 3, -x - 12].map((lx) => (
        <g key={lx}>
          <rect x={lx} y={y + 1} width={9} height={5} rx={2} fill={LIGHT} />
          <rect x={lx} y={-y - 6} width={9} height={state === 3 ? 8 : 5} rx={2} fill={state === 3 ? "#ff2d2d" : "#7f1d1d"} />
        </g>
      ))}
      {(state === 1 || state === 2) && [y - 2, -y - 8].map((ly) => <rect key={ly} className="board-blink" x={side} y={ly} width={11} height={10} rx={4} fill={BLINK} />)}
    </>
  );
}
const Car = ({ color, state }: { color: string; state: number }) => (
  <Vehicle w={40} l={76} color={color} state={state}>
    <rect x={-27} y={-14} width={8} height={6} rx={2} fill={color} /><rect x={19} y={-14} width={8} height={6} rx={2} fill={color} />
    <rect x={-15} y={-20} width={30} height={16} rx={4} fill={GLASS} stroke="#0002" /><rect x={-15} y={16} width={30} height={11} rx={4} fill={GLASS} stroke="#0002" />
  </Vehicle>
);
const Rider = ({ color }: { color: string }) => <><ellipse cx={0} cy={4} rx={11} ry={8} fill={color} /><circle cx={0} cy={2} r={7} fill="#1f2937" /></>;

const LAMPS = [["#ef4444"], ["#ef4444", "#facc15"], ["#22c55e"], ["#facc15"]];
const DRAW: Record<Thing, (state: number) => React.ReactNode> = {
  car_blue: (s) => <Car color="#2563eb" state={s} />,
  car_red: (s) => <Car color="#dc2626" state={s} />,
  car_white: (s) => <Car color="#f8fafc" state={s} />,
  car_yellow: (s) => <Car color="#eab308" state={s} />,
  bus: (s) => <Vehicle w={50} l={150} color="#16a34a" state={s}><rect x={-20} y={-68} width={40} height={14} rx={3} fill={GLASS} />{[-36, 0, 36].map((y) => <rect key={y} x={-13} y={y - 8} width={26} height={16} rx={3} fill="#15803d" />)}</Vehicle>,
  truck: (s) => <Vehicle w={50} l={135} color="#e2e8f0" state={s}><rect x={-25} y={-67} width={50} height={36} rx={8} fill="#7c3aed" /><rect x={-19} y={-56} width={38} height={13} rx={3} fill={GLASS} /><path d="M-25 -28H25" stroke="#64748b" strokeWidth={4} /></Vehicle>,
  emergency: (s) => (
    <Vehicle w={44} l={92} color="#f8fafc" state={s}>
      <rect x={-16} y={-30} width={32} height={15} rx={4} fill={GLASS} stroke="#0002" />
      <rect x={-18} y={-9} width={18} height={9} rx={2} fill="#dc2626" /><rect x={0} y={-9} width={18} height={9} rx={2} fill="#2563eb" />
      <path d="M-20 12H20" stroke="#dc2626" strokeWidth={7} />
    </Vehicle>
  ),
  motorcycle: () => <><rect x={-4} y={-31} width={8} height={62} rx={4} fill="#111827" /><rect x={-7} y={-16} width={14} height={36} rx={6} fill="#dc2626" /><path d="M-15 -14H15" stroke="#111827" strokeWidth={4} strokeLinecap="round" /><Rider color="#dc2626" /></>,
  bicycle: () => <><path d="M0 -28V-8M0 8V28" stroke="#111827" strokeWidth={5} strokeLinecap="round" /><path d="M0 -14V14" stroke="#0891b2" strokeWidth={4} /><path d="M-12 -11H12" stroke="#111827" strokeWidth={3} strokeLinecap="round" /><Rider color="#0891b2" /></>,
  person: () => <><ellipse cx={7} cy={-6} rx={5} ry={8} fill="#1f2937" /><ellipse cx={-7} cy={6} rx={5} ry={8} fill="#1f2937" /><ellipse rx={18} ry={10} fill="#f59e0b" /><circle r={9} fill="#7c4a2d" /></>,
  light: (s) => <><rect x={-17} y={-44} width={34} height={88} rx={9} fill="#111827" stroke="#fff" strokeWidth={2} />{["#ef4444", "#facc15", "#22c55e"].map((c, i) => <circle key={c} cy={-28 + i * 28} r={11} fill={LAMPS[s].includes(c) ? c : "#374151"} />)}</>,
};

export function Picture({ what, state }: Pick<Item, "what" | "state">) {
  if (isSign(what)) return <image href={`/board/${what.slice(5)}.webp`} x={-36} y={-36} width={72} height={72} />;
  return DRAW[what as Thing](state);
}

/** Half the height of the picture: how far the turning handle stands. */
export const reach = (what: Item["what"]) => (what === "bus" ? 75 : what === "truck" ? 68 : what === "emergency" ? 46 : what === "person" ? 20 : 42);
