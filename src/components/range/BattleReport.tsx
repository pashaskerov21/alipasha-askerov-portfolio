import type { Report } from "./battle";
import s from "./range.module.css";

/** a team battle told in numbers: who fell where, who got support */
export default function BattleReport({ report: r }: { report: Report }) {
  // (left and right as you see the field)
  const rows: [string, string | number, string | number][] = [
    ["Formation", r.formation[0], r.formation[1]],
    ["Fallen · left", r.fallen[0][0], r.fallen[1][0]],
    ["Fallen · middle", r.fallen[0][1], r.fallen[1][1]],
    ["Fallen · right", r.fallen[0][2], r.fallen[1][2]],
    ["Reinforcements", r.reinforcements[0], r.reinforcements[1]],
    ["Machine-gun kills", r.guns[0], r.guns[1]],
  ];
  return (
    <table className={s.report}>
      <thead><tr><th /><th>Yours</th><th>Theirs</th></tr></thead>
      <tbody>{rows.map(([name, a, b]) => <tr key={name}><th scope="row">{name}</th><td>{a}</td><td>{b}</td></tr>)}</tbody>
    </table>
  );
}
