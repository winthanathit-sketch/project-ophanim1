import type { Lang } from "@/components/NoteWriter/shared";
import type { Area, BlindResult } from "@/lib/note/brain";

const WIDTH = 960;
const ROW = 38;
const TOP = 34;
const LEFT_X = 250;
const RIGHT_X = WIDTH - 250;

interface Props {
  groups: Area[];
  lessons: Map<string, number>;
  seen: BlindResult[];
  current: BlindResult | null;
  lang: Lang;
}
interface Node {
  id: string;
  label: string;
  x: number;
  y: number;
}
type State = "caught" | "missed" | "idle";

const LINE: Record<State, string> = {
  caught: "stroke-emerald-500",
  missed: "stroke-red-500",
  idle: "stroke-border",
};
const DOT: Record<State, string> = {
  caught: "fill-emerald-500",
  missed: "fill-red-500",
  idle: "fill-muted-foreground",
};

const LABEL_MAX = 27;
/** A name without its bracketed part, cut to fit beside the dot. */
function shorten(name: string): string {
  const text = name.replace(/\s*\(.*\)$/, "");
  return text.length > LABEL_MAX ? `${text.slice(0, LABEL_MAX - 1)}…` : text;
}

/** Split the areas into two columns of about the same height. */
function place(groups: Area[], lang: Lang): { nodes: Node[]; titles: Node[]; height: number } {
  const rows = groups.map((g) => g.scenarios.length + 1);
  const half = rows.reduce((a, b) => a + b, 0) / 2;
  const nodes: Node[] = [];
  const titles: Node[] = [];
  const used = [0, 0];
  for (const [i, group] of groups.entries()) {
    const side = rows.slice(0, i).reduce((a, b) => a + b, rows[i] / 2) < half ? 0 : 1;
    const x = side === 0 ? LEFT_X : RIGHT_X;
    const y = () => TOP + used[side]++ * ROW;
    titles.push({ id: group.id, label: group.name[lang], x, y: y() });
    for (const s of group.scenarios) nodes.push({ id: s.id, label: shorten(s.name[lang]), x, y: y() });
  }
  return { nodes, titles, height: Math.max(...used) * ROW + TOP };
}

function stateOf(id: string, seen: BlindResult[]): State {
  const asked = seen.filter((r) => r.attack && r.should.includes(id));
  if (asked.some((r) => r.saw.includes(id))) return "caught";
  return asked.length > 0 ? "missed" : "idle";
}

/** The AI in the middle, joined to everything it knows. */
export function Network({ groups, lessons, seen, current, lang }: Readonly<Props>) {
  const { nodes, titles, height } = place(groups, lang);
  const middle = { x: WIDTH / 2, y: height / 2 };
  const active = new Set(current ? [...current.should, ...current.saw] : []);
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <svg viewBox={`0 0 ${WIDTH} ${height}`} className="block w-full min-w-[720px]" role="img" aria-label={lang === "th" ? "แผนผังความรู้ของ AI" : "Map of what the AI knows"}>
        {nodes.map((n) => {
          const state = stateOf(n.id, seen);
          const bend = (n.x + middle.x) / 2;
          const d = `M${n.x} ${n.y}C${bend} ${n.y} ${bend} ${middle.y} ${middle.x} ${middle.y}`;
          return (
            <g key={n.id}>
              <path d={d} fill="none" strokeWidth={state === "idle" ? 1 : 2.5} className={`transition-colors duration-300 ${LINE[state]}`} />
              {active.has(n.id) && (
                <path d={d} fill="none" strokeWidth={4} strokeDasharray="10 14" className="stroke-brand motion-safe:animate-[brain-pulse_0.45s_linear_infinite]" />
              )}
            </g>
          );
        })}
        {titles.map((n) => (
          <text key={n.id} x={n.x < middle.x ? n.x - 20 : n.x + 20} y={n.y} dominantBaseline="central" textAnchor={n.x < middle.x ? "end" : "start"} className="fill-muted-foreground text-[13px]">
            {n.label}
          </text>
        ))}
        {nodes.map((n) => (
          <g key={n.id}>
            <circle cx={n.x} cy={n.y} r={5 + Math.min(lessons.get(n.id) ?? 0, 8)} className={`transition-colors duration-300 ${DOT[stateOf(n.id, seen)]}`} />
            <text x={n.x < middle.x ? n.x - 20 : n.x + 20} y={n.y} dominantBaseline="central" textAnchor={n.x < middle.x ? "end" : "start"} className="fill-foreground text-[15px] font-medium">
              {n.label}
            </text>
          </g>
        ))}
        <circle cx={middle.x} cy={middle.y} r={54} strokeWidth={3} className="fill-card stroke-brand" />
        <text x={middle.x} y={middle.y} dominantBaseline="central" textAnchor="middle" className="fill-foreground text-[30px] font-semibold">AI</text>
      </svg>
      <style>{"@keyframes brain-pulse{from{stroke-dashoffset:0}to{stroke-dashoffset:-24}}"}</style>
    </div>
  );
}
