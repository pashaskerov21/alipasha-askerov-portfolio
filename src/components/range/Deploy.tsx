import { BACK_U, HALF_X, HQ_U, REAR_U, REAR_X } from "./field";
import { useState } from "react";
import { ARMY, FILLERS, GARRISON, LAYOUTS, REAR, SPARES, SQUAD, SQUADS, getLayout, patternAt, setLayout, slotAt } from "./formations";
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
  const [lay, setLay] = useState(getLayout());
  return (
    <div className={s.deploy} role="dialog" aria-label="Your army">
      <figure>
        <svg viewBox={`${-HALF_X} ${-DEPTH} ${HALF_X * 2} ${DEPTH * 2}`} role="img" aria-label="Your ten squads in boxes in the middle of the field">
          <rect className={s.dField} x={-HALF_X} y={-DEPTH} width={HALF_X * 2} height={DEPTH * 2} />
          <line className={s.dMid} x1={-HALF_X} x2={HALF_X} y1={0} y2={0} />
          <Base side={-1} />
          <Base side={1} />
          <text x={52} y={-DEPTH + 9}>THEM</text>
          <g className={s.dFixed}>
            {[...FILLERS, ...SPARES].map((p, i) => <circle key={`r${i}`} cx={p.x} cy={HQ_U + p.l} r={0.7} />)}
            {GARRISON.map((p, i) => <circle key={i} cx={p.x} cy={HQ_U + p.l} r={0.9} />)}
            {REAR_X.flatMap((cx) => Array.from({ length: 10 }, (_, i) => <circle key={`${cx}:${i}`} cx={cx - 9 + i * 2} cy={REAR_U + 2} r={0.8} />))}
          </g>
          <g className={s.dAttack}>
            {Array.from({ length: SQUADS }, (_, n) => {
              const [cx, cu] = slotAt(2, n);
              return Array.from({ length: SQUAD }, (_, j) => { const [dx, du] = patternAt(n, j); return <circle key={`${n}:${j}`} cx={cx + dx} cy={cu + du} r={1.1} />; });
            })}
          </g>
          <text x={-LEFT} y={HQ_U + 30}>ARMY {ARMY}</text>
          <text x={LEFT} y={HQ_U + 30}>REAR {REAR}</text>
        </svg>
      </figure>
      <div className={s.dSide}>
        <h2>Your army</h2>
        <p>{SQUADS} squads of {SQUAD} start in boxes and spread out to fight in the middle. From 40 seconds support comes up in boxes beside each house in five waves: 50 for the side with more men standing, 25 for the other. When the fifth is up, both reserves go in together across the field and fifty more come up beside each house to defend it. When nobody is left out there, the house comes out.</p>
        <div className={s.dForm}>
          <span>Formation</span>
          <div>
            {LAYOUTS.map((l, i) => <button key={l.name} type="button" aria-pressed={lay === i} onClick={() => { setLayout(i); setLay(i); }}>{l.name}</button>)}
          </div>
          <p>{LAYOUTS[lay].note}</p>
        </div>
        <div className={s.dActions}>
          <button type="button" className={s.ghost} onClick={onBack}>Back</button>
          <button type="button" className={s.start} onClick={onGo}>Go <span>→</span></button>
        </div>
      </div>
    </div>
  );
}
const LEFT = 50;
