// 妖怪を条件で絞り込む（必殺範囲・種族・装備枠・得意属性）。条件はすべてそろうものだけを出す
import { useMemo, useState } from "react";
import type { Yokai } from "../types";
import { TRIBES, YOKAI, displayName } from "../lib/data";
import { RANGE_NAMES } from "../lib/range";
import { NO_FILTER, filterCount, matchesFilter, type YokaiFilter } from "../lib/yokaiFilter";

/** 得意属性の並び */
const ELEMENTS = ["火", "水", "雷", "土", "氷", "風"];
/** 必殺範囲の並び（前から後ろへ。そのあと形の単純なものから） */
const RANGE_ORDER = ["前1列", "前2列", "後ろ1列", "後ろ2列", "縦1列", "左右2列", "十字", "T字", "ひし形", "バツ字", "ななめ1列", "ななめ（階段）"];
const MASK_OF: Record<string, string> = Object.fromEntries(Object.entries(RANGE_NAMES).map(([mask, name]) => [name, mask]));
/** 種族：ふつうの8つのあとに、データにある残り（怪魔・エンマ・ハグレ） */
const TRIBE_LIST = [...TRIBES, ...new Set(YOKAI.map((y) => y.tribe ?? "").filter((t) => t && !TRIBES.includes(t)))];

type Key = keyof YokaiFilter;
interface Choice {
  key: Key;
  value: string | number;
  label: string;
  /** 必殺範囲の図 */
  mask?: string;
}
interface Group {
  title: string;
  /** 上にまとめて出すときの書き方 */
  short: (label: string) => string;
  choices: Choice[];
}

const withValue = (f: YokaiFilter, key: Key, value: string | number): YokaiFilter => ({ ...f, [key]: value }) as YokaiFilter;
const countOf = (f: YokaiFilter) => YOKAI.reduce((n, y) => n + (matchesFilter(y, f) ? 1 : 0), 0);

/** データに1匹もいない選択肢は出さない */
const GROUPS: Group[] = (
  [
    {
      title: "必殺範囲",
      short: (l) => l,
      choices: RANGE_ORDER.filter((n) => MASK_OF[n]).map((n) => ({ key: "range", value: MASK_OF[n], label: n, mask: MASK_OF[n] })),
    },
    { title: "種族", short: (l) => l, choices: TRIBE_LIST.map((t) => ({ key: "tribe", value: t, label: t })) },
    { title: "装備枠", short: (l) => `装備枠${l}`, choices: [1, 2].map((n) => ({ key: "slots", value: n, label: `${n}つ` })) },
    { title: "得意属性", short: (l) => `得意${l}`, choices: ELEMENTS.map((e) => ({ key: "strong", value: e, label: e })) },
  ] as Group[]
).map((g) => ({ ...g, choices: g.choices.filter((c) => countOf(withValue(NO_FILTER, c.key, c.value)) > 0) }));

interface Props {
  filter: YokaiFilter;
  onFilter: (f: YokaiFilter) => void;
  /** いまの枠の妖怪（一覧で目立たせる） */
  currentId: number | null;
  onPick: (y: Yokai) => void;
}

export function YokaiFinder({ filter, onFilter, currentId, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const active = filterCount(filter) > 0;
  const hits = useMemo(() => (active ? YOKAI.filter((y) => matchesFilter(y, filter)) : []), [filter, active]);
  // 選択肢ごとの「それを選んだら何匹になるか」
  const counts = useMemo(
    () => (open ? GROUPS.map((g) => g.choices.map((c) => countOf(withValue(filter, c.key, c.value)))) : null),
    [filter, open],
  );
  const summary = GROUPS.flatMap((g) => g.choices.filter((c) => filter[c.key] === c.value).map((c) => g.short(c.label))).join("・");

  return (
    <div className="finder">
      <div className="finder-bar">
        <button type="button" className="btn ghost small" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? "絞り込みを閉じる" : "条件で絞り込む"}
        </button>
        {active && (
          <>
            <span className="finder-summary">
              {summary}：{hits.length}匹
            </span>
            <button type="button" className="btn ghost small" onClick={() => onFilter(NO_FILTER)}>
              解除
            </button>
          </>
        )}
      </div>

      {open && counts && (
        <div className="finder-panel">
          {GROUPS.map((g, gi) => (
            <div className="finder-group" role="group" aria-label={g.title} key={g.title}>
              <span className="finder-label">{g.title}</span>
              <div className="finder-chips">
                {g.choices.map((c, ci) => {
                  const on = filter[c.key] === c.value;
                  const n = counts[gi][ci];
                  return (
                    <button
                      key={String(c.value)}
                      type="button"
                      className={on ? "fchip on" : "fchip"}
                      aria-pressed={on}
                      disabled={!on && n === 0}
                      title={on ? "もう一度押すと外します" : undefined}
                      onClick={() => onFilter(withValue(filter, c.key, on ? NO_FILTER[c.key] : c.value))}
                    >
                      {c.mask && (
                        <span className="range-grid mini" aria-hidden="true">
                          {[...c.mask].map((b, i) => (
                            <span key={i} className={b === "1" ? "on" : undefined} />
                          ))}
                        </span>
                      )}
                      {c.label}
                      <small>{n}</small>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {active ? (
            <>
              <p className="finder-count">条件に合う妖怪：{hits.length}匹（押すと、この枠に入ります）</p>
              <ul className="finder-results">
                {hits.map((y) => (
                  <li key={y.id}>
                    <button
                      type="button"
                      className={y.id === currentId ? "on" : undefined}
                      aria-current={y.id === currentId ? "true" : undefined}
                      onClick={() => {
                        onPick(y);
                        setOpen(false);
                      }}
                    >
                      {displayName(y)}
                      {y.rank && <small>{y.rank}</small>}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="hint">条件を押すと、合う妖怪がここに並びます。数字は、その条件にしたときの数です。</p>
          )}
          <p className="hint">
            条件は全部そろう妖怪だけを出します（同じ欄では1つだけ選べます）。範囲の図は下が前です。必殺範囲が分からない妖怪（回復・強化の必殺技など）は、必殺範囲で絞ると出ません。
          </p>
        </div>
      )}
    </div>
  );
}
