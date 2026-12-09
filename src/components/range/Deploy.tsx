import { BACK_U, HALF_X, HQ_U, REAR_U, REAR_X } from "./field";
import { ARMY, FILLERS, GARRISON, REAR, SPARES, SQUAD, SQUADS, STAGES, STAGE_U, patternAt, slotAt } from "./formations";
import s from "./range.module.css";

/** the middle line is the middle of the sketch, your headquarters the bottom: `y` is metres back from the middle */
const DEPTH = BACK_U;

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

/** before a headquarters battle: your army round your house, the stages of the field, and Go */
export default function Deploy({ onGo, onBack }: { onGo: () => void; onBack: () => void }) {
  const stages = [HQ_U + 8, STAGE_U[2], STAGE_U[3]];
  return (
    <div className={s.deploy} role="dialog" aria-label="Your army">
      <figure>
        <svg viewBox={`${-HALF_X} ${-DEPTH} ${HALF_X * 2} ${DEPTH * 2}`} role="img" aria-label="Your ten squads on both sides of your house, and the stages of the field">
          <rect className={s.dField} x={-HALF_X} y={-DEPTH} width={HALF_X * 2} height={DEPTH * 2} />
          <line className={s.dMid} x1={-HALF_X} x2={HALF_X} y1={0} y2={0} />
          <Base side={-1} />
          <Base side={1} />
          <text x={52} y={-DEPTH + 9}>THEM</text>
          {[2, 3].map((n) => <g key={n}><line className={s.dMid} x1={-HALF_X} x2={HALF_X} y1={stages[n - 1]} y2={stages[n - 1]} /><text x={-HALF_X + 24} y={stages[n - 1] - 3}>{n}. {STAGES[n - 1].toUpperCase()}</text></g>)}
          <text x={-HALF_X + 24} y={HQ_U + 6 - 24}>1. {STAGES[0].toUpperCase()}</text>
          <g className={s.dFixed}>
            {[...FILLERS, ...SPARES].map((p, i) => <circle key={`r${i}`} cx={p.x} cy={HQ_U + p.l} r={0.7} />)}
            {GARRISON.map((p, i) => <circle key={i} cx={p.x} cy={HQ_U + p.l} r={0.9} />)}
            {REAR_X.flatMap((cx) => Array.from({ length: 10 }, (_, i) => <circle key={`${cx}:${i}`} cx={cx - 9 + i * 2} cy={REAR_U + 2} r={0.8} />))}
          </g>
          <g className={s.dAttack}>
            {Array.from({ length: SQUADS }, (_, n) => {
              const [cx, cu] = slotAt(1, n);
              return Array.from({ length: SQUAD }, (_, j) => { const [dx, du] = patternAt(n, j); return <circle key={`${n}:${j}`} cx={cx + dx} cy={cu + du} r={1.1} />; });
            })}
          </g>
          <text x={-LEFT} y={HQ_U + 30}>ARMY {ARMY}</text>
          <text x={LEFT} y={HQ_U + 30}>REAR {REAR}</text>
        </svg>
      </figure>
      <div className={s.dSide}>
        <h2>Your army</h2>
        <p>{SQUADS} squads of {SQUAD}, each in its own shape, wait round your house. Support comes up behind it from 40 seconds: more of it for the side with more men standing. The enemy commands itself.</p>
        <ul className={s.dKeys}>
          <li><kbd>Z</kbd><kbd>X</kbd><kbd>V</kbd><kbd>B</kbd> army, reserve, house, all</li>
          <li><kbd>1</kbd> round the house · <kbd>2</kbd> your half · <kbd>3</kbd> their half · <kbd>4</kbd> assault</li>
          <li><kbd>5</kbd> your officers take over</li>
          <li>The house: <kbd>2</kbd> to <kbd>4</kbd> and everyone runs out to the centre; <kbd>1</kbd> and they go home</li>
        </ul>
        <div className={s.dActions}>
          <button type="button" className={s.ghost} onClick={onBack}>Back</button>
          <button type="button" className={s.start} onClick={onGo}>Go <span>→</span></button>
        </div>
      </div>
    </div>
  );
}
const LEFT = 50;
