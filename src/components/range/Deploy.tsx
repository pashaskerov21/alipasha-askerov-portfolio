import { useEffect, useRef } from "react";
import { BACK_U, START_U, HALF_X, HQ_U, REAR_U, REAR_X } from "./field";
import { attackerRoute, attackerSpots, FORMATIONS, GARRISON, LANE_X, RESERVE, SPARES, SIDE, type Formation, type FormationId } from "./formations";
import s from "./range.module.css";

/** the middle line is the middle of the sketch, your headquarters the bottom: `y` is metres back from the middle */
const DEPTH = BACK_U;
const PACE = 4; // m/s, about what an attacker covers
const SPEED = 8; // the sketch plays this many times faster than the battle
const REST = 12; // battle seconds the last frame is held before it starts over

/** each attacker's walk: when it sets off, and the points it passes with the distance to each */
function walks(f: Formation) {
  // (for Turan, some of theirs too, to show who the crescent closes on: they walk up, then follow the centre)
  const bait = f.id !== "turan" ? [] : Array.from({ length: 40 }, (_, i) => {
    const x = (i % 10 - 4.5) * 3.4, back = Math.floor(i / 10) * 3.2;
    return measured(0, [[x, -START_U - back], [x, -3 - back], [x * 0.9, 36 - back * 1.5]]);
  });
  return [...attackerSpots(f).map((p) => {
    const { go, way } = attackerRoute(f, p);
    const pts: [number, number][] = [[p.x, p.u], ...way];
    // (they bunch on one point at the end: spread a little, so the sketch still shows how many got there)
    const [ex, eu] = pts[pts.length - 1];
    if (f.id !== "turan") pts[pts.length - 1] = [ex + (p.col - 4.5) * 1.6, eu + p.rank * 2.2];
    return measured(go, pts);
  }), ...bait];
}

function measured(go: number, pts: [number, number][]) {
  const at = [0];
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { go, pts, at };
}

/** the formation played out on the sketch: no fighting, only who moves when and where to */
function Moves({ form }: { form: Formation }) {
  const dots = useRef<SVGGElement>(null), clock = useRef<SVGTextElement>(null);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return; // (the routes drawn below say it without moving)
    const all = walks(form);
    const end = Math.max(...all.map((w) => w.go + w.at[w.at.length - 1] / PACE));
    let raf = 0, t0 = 0;
    const frame = (now: number) => {
      t0 ||= now;
      const t = (((now - t0) / 1000) * SPEED) % (end + REST);
      all.forEach((w, n) => {
        const d = Math.max(0, t - w.go) * PACE;
        let i = 1;
        while (i < w.pts.length - 1 && w.at[i] < d) i++;
        const k = Math.min(1, Math.max(0, (d - w.at[i - 1]) / (w.at[i] - w.at[i - 1] || 1)));
        const c = dots.current?.children[n];
        c?.setAttribute("cx", String(w.pts[i - 1][0] + (w.pts[i][0] - w.pts[i - 1][0]) * k));
        c?.setAttribute("cy", String(w.pts[i - 1][1] + (w.pts[i][1] - w.pts[i - 1][1]) * k));
      });
      const sec = Math.floor(Math.min(t, end));
      if (clock.current) clock.current.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [form]);
  const all = walks(form), mine = attackerSpots(form).length;
  return (
    <>
      {/* one route a lane, from the middle of its front rank */}
      {[0, 1, 2].map((lane) => {
        const spots = attackerSpots(form), n = spots.findIndex((p) => p.lane === lane && p.col === 4);
        return n < 0 ? null : <polyline key={lane} className={s.dRoute} points={all[n].pts.join(" ")} />;
      })}
      {/* (keyed by formation, so a new pick starts from its own places) */}
      <g key={form.id} ref={dots} className={s.dAttack}>
        {all.map((w, i) => <circle key={i} cx={w.pts[0][0]} cy={w.pts[0][1]} r={1.5} className={i >= mine ? s.dFoe : undefined} />)}
      </g>
      <text ref={clock} className={s.dClock} x={HALF_X - 4} y={-DEPTH + 9}>0:00</text>
    </>
  );
}

/** a headquarters with its balconies and its rear walls, yours (1) at the bottom or theirs (-1) at the top */
function Base({ side }: { side: 1 | -1 }) {
  const y = (u: number, h = 0) => (side === 1 ? u : -u - h);
  return (
    <>
      <rect className={s.dBalc} x={-15} y={y(HQ_U - 3, 3)} width={30} height={3} />
      <rect className={s.dBalc} x={-18} y={y(HQ_U + 3, 14)} width={36} height={14} />
      <rect className={s.dHq} x={-15} y={y(HQ_U, 20)} width={30} height={20} />
      {REAR_X.map((x) => <rect key={x} className={s.dWall} x={x - 10} y={y(REAR_U - 0.8, 1.6)} width={20} height={1.6} />)}
    </>
  );
}

/** before a headquarters battle: the field from above, your troops where the formation puts them and how they move, and Go */
export default function Deploy({ value, onChange, onGo, onBack }: { value: FormationId; onChange: (f: FormationId) => void; onGo: () => void; onBack: () => void }) {
  const form = FORMATIONS.find((f) => f.id === value)!;
  return (
    <div className={s.deploy} role="dialog" aria-label="Deploy your troops">
      <figure>
        <svg viewBox={`${-HALF_X} ${-DEPTH} ${HALF_X * 2} ${DEPTH * 2}`} role="img" aria-label={`${form.label}: ${form.lanes.join(", ")} attackers on the left, middle and right`}>
          <rect className={s.dField} x={-HALF_X} y={-DEPTH} width={HALF_X * 2} height={DEPTH * 2} />
          <line className={s.dMid} x1={-HALF_X} x2={HALF_X} y1={0} y2={0} />
          {[-1, 0, 1].map((k) => <circle key={k} className={s.dFlag} cx={k * LANE_X} cy={0} r={14} />)}
          <Base side={-1} />
          <Base side={1} />
          <text x={-LANE_X} y={-DEPTH + 9}>THEM</text>
          <g className={s.dFixed}>
            {[...RESERVE, ...SPARES].map((p, i) => <circle key={`r${i}`} cx={p.x} cy={HQ_U + p.l} r={0.7} />)}
            {GARRISON.map((p, i) => <circle key={i} cx={p.x} cy={HQ_U + p.l} r={0.9} />)}
            {REAR_X.flatMap((cx) => Array.from({ length: 10 }, (_, i) => <circle key={`${cx}:${i}`} cx={cx - 9 + i * 2} cy={REAR_U + 2} r={0.8} />))}
          </g>
          {form.lanes.map((n, i) => <text key={i} className={s.dCount} x={(i - 1) * LANE_X} y={30}>{n}</text>)}
          <Moves form={form} />
          <text x={-LANE_X} y={REAR_U + 11}>REAR 30</text>
          <text x={52} y={HQ_U + 12}>HQ {GARRISON.length} + {RESERVE.length + SPARES.length}</text>
        </svg>
      </figure>
      <div className={s.dSide}>
        <h2>{SIDE} vs {SIDE}</h2>
        <div className={s.dForms}>
          {FORMATIONS.map((f) => <button key={f.id} type="button" aria-pressed={f.id === value} onClick={() => onChange(f.id)}>{f.label}</button>)}
        </div>
        <p>{form.note}. They pick theirs at random.</p>
        <div className={s.dActions}>
          <button type="button" className={s.ghost} onClick={onBack}>Back</button>
          <button type="button" className={s.start} onClick={onGo}>Go <span>→</span></button>
        </div>
      </div>
    </div>
  );
}
