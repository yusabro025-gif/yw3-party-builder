// メイン3体の初期位置：3×3 の盤面か番号で選ぶ。選んだマスは赤く出す
import { useState } from "react";
import type { Member } from "../types";
import { displayName, yokaiById } from "../lib/data";
import { MAIN_COUNT, POSITION_NUMBERS, type Positions, hasPositions, noPositions, posMark, setPosition } from "../lib/position";
import { slotLabel } from "./SlotGrid";

interface Props {
  members: Member[];
  positions: Positions;
  onChange: (ps: Positions) => void;
}

export function StartPositions({ members, positions, onChange }: Props) {
  /** 自分で選んだ「いま置くメイン」。選んでいなければ、まだ決まっていないメインを上から順に置く */
  const [picked, setPicked] = useState<number | null>(null);
  const unset = positions.findIndex((n) => n == null);
  const active = picked ?? (unset >= 0 ? unset : null);
  const nameOf = (i: number) => displayName(yokaiById(members[i].yokaiId));

  const place = (i: number, pos: number | null) => {
    onChange(setPosition(positions, i, pos));
    setPicked(null);
  };
  const press = (pos: number) => {
    const at = positions.indexOf(pos);
    if (at >= 0) {
      // 赤いマスを押したら外して、そのまま置き直せるようにする
      onChange(setPosition(positions, at, null));
      setPicked(at);
    } else if (active != null) place(active, pos);
  };

  return (
    <section className="panel start-pos" aria-label="初期位置">
      <div className="panel-head">
        <h2>初期位置（メイン）</h2>
        {hasPositions(positions) && (
          <button
            type="button"
            className="btn ghost small"
            onClick={() => {
              onChange(noPositions());
              setPicked(null);
            }}
          >
            全部はずす
          </button>
        )}
      </div>
      <div className="start-pos-body">
        <div className="pos-board">
          <div className="pos-cells" role="group" aria-label="3×3の盤面">
            {POSITION_NUMBERS.map((n) => {
              const at = positions.indexOf(n);
              const who = at >= 0 ? nameOf(at) || slotLabel(at) : "";
              return (
                <button
                  type="button"
                  key={n}
                  className={at >= 0 ? "on" : undefined}
                  aria-pressed={at >= 0}
                  aria-label={`${n}番${who ? `：${who}` : ""}`}
                  title={at >= 0 ? "押すと外します" : undefined}
                  disabled={at < 0 && active == null}
                  onClick={() => press(n)}
                >
                  <b>{n}</b>
                  {who && <span>{who}</span>}
                </button>
              );
            })}
          </div>
          <div className="pos-holes" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
        </div>
        <div className="pos-list">
          {Array.from({ length: MAIN_COUNT }, (_, i) => (
            <div key={i} className={`pos-row${i === active ? " active" : ""}`}>
              <button type="button" aria-pressed={i === active} onClick={() => setPicked(i)}>
                <small>{slotLabel(i)}</small>
                {nameOf(i) || <span className="muted">（空き）</span>}
              </button>
              <select
                aria-label={`${slotLabel(i)}の初期位置`}
                value={positions[i] ?? ""}
                onChange={(e) => place(i, e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">未設定</option>
                {POSITION_NUMBERS.map((n) => (
                  <option key={n} value={n}>
                    {posMark(n)}
                  </option>
                ))}
              </select>
            </div>
          ))}
          <p className="hint">
            {active != null
              ? `${slotLabel(active)}を置くマスを押すか、番号で選んでください。赤いマスを押すと外れます。`
              : "動かすときは、メインを選んでから新しいマスを押してください。赤いマスを押すと外れます。"}
          </p>
        </div>
      </div>
    </section>
  );
}
