import { useState } from "react";
import type { Member } from "../types";
import { currentRank, displayName, isMyNyan, memberStats, tribeOf, yokaiById } from "../lib/data";
import { FORMATION_EFFECTS, activeFormations, tribeCounts } from "../lib/formation";
import { type Positions, posMark } from "../lib/position";

const SHORT = ["HP", "力", "妖", "守", "速"];

export const slotLabel = (i: number) => (i < 3 ? `メイン${i + 1}` : `サブ${i - 2}`);

interface Props {
  members: Member[];
  positions: Positions;
  selected: number;
  onSelect: (i: number) => void;
  onSwap: (a: number, b: number) => void;
}

export function SlotGrid({ members, positions, selected, onSelect, onSwap }: Props) {
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);

  const card = (i: number) => {
    const m = members[i];
    const y = yokaiById(m.yokaiId);
    const stats = memberStats(m, y);
    const rank = currentRank(y, m.ageRank);
    const tribe = tribeOf(m, y);
    const equips = [...(isMyNyan(y) && m.custom ? [m.custom.skill, m.custom.technique, m.custom.soultimate] : []), ...m.equips].filter(Boolean);
    return (
      <button
        type="button"
        key={i}
        className={`slot ${i === selected ? "selected" : ""} ${over === i && dragFrom !== i ? "over" : ""} ${y ? "" : "empty"}`}
        onClick={() => onSelect(i)}
        draggable={!!y}
        onDragStart={(e) => {
          setDragFrom(i);
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragEnd={() => {
          setDragFrom(null);
          setOver(null);
        }}
        onDragOver={(e) => {
          if (dragFrom !== null) {
            e.preventDefault();
            setOver(i);
          }
        }}
        onDragLeave={() => setOver((o) => (o === i ? null : o))}
        onDrop={(e) => {
          e.preventDefault();
          if (dragFrom !== null && dragFrom !== i) onSwap(dragFrom, i);
          setDragFrom(null);
          setOver(null);
        }}
        aria-label={`${slotLabel(i)}：${y ? displayName(y) : "空き"}${positions[i] != null ? `（初期位置${positions[i]}番）` : ""}`}
      >
        <span className="slot-pos">
          {slotLabel(i)}
          {positions[i] != null && <span className="slot-start">位置{posMark(positions[i])}</span>}
        </span>
        {y ? (
          <>
            <span className="slot-name">{displayName(y)}</span>
            <span className="slot-meta">
              Lv{m.level}
              {m.ageRank > 0 && <span className="age">アゲ+{m.ageRank}</span>}
              {rank && <span className="rank">ランク{rank}</span>}
              {tribe && <span>{tribe}</span>}
            </span>
            <span className="slot-stats">
              {stats ? (
                stats.map((v, k) => (
                  <span key={k}>
                    <b>{SHORT[k]}</b>
                    {v}
                  </span>
                ))
              ) : (
                <span className="muted">{isMyNyan(y) ? "ステータス 未入力" : "個体値 未入力"}</span>
              )}
            </span>
            <span className="slot-equips">{equips.length ? equips.join("・") : "そうびなし"}</span>
          </>
        ) : (
          <span className="slot-add">＋ 妖怪を入れる</span>
        )}
      </button>
    );
  };

  return (
    <div className="slot-grid">
      <div className="slot-row">
        <span className="row-label main">メイン</span>
        {[0, 1, 2].map(card)}
      </div>
      <div className="slot-row">
        <span className="row-label sub">サブ</span>
        {[3, 4, 5].map(card)}
      </div>
      <Formations members={members} />
      <p className="hint">ドラッグで並びを入れ替えられます。</p>
    </div>
  );
}

/** 発動している陣と、種族ごとの数 */
function Formations({ members }: { members: Member[] }) {
  const active = activeFormations(members);
  const counts = [...tribeCounts(members)].filter(([t]) => FORMATION_EFFECTS[t]).sort((a, b) => b[1] - a[1]);
  return (
    <div className="formations" aria-label="陣形">
      {active.length ? (
        active.map((f) => (
          <span key={f.tribe} className={`formation ${f.isTrue ? "true" : ""}`}>
            <b>{f.name}</b>
            {f.effect}
          </span>
        ))
      ) : (
        <span className="muted">陣形なし（同じ種族を3体そろえると発動、6体で「真」）</span>
      )}
      {counts.length > 0 && (
        <span className="tribe-counts">
          {counts.map(([t, n]) => (
            <span key={t}>
              {t}
              {n}
            </span>
          ))}
        </span>
      )}
    </div>
  );
}
