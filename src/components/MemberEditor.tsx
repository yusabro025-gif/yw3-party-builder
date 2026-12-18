import { useMemo, useState } from "react";
import type { Member, Yokai } from "../types";
import {
  ALL_SKILLS,
  ALL_SOULTIMATES,
  ALL_TECHNIQUES,
  EQUIPMENT,
  NYANPAI,
  SKILL_DESC,
  SOULS,
  TRIBES,
  currentRank,
  displayName,
  equipBonus,
  fitEquips,
  isMyNyan,
  itemDesc,
  memberStatInput,
  powerText,
  profileText,
  tribeOf,
  yokaiById,
} from "../lib/data";
import { newMember } from "../lib/party";
import { RANGE_NAMES } from "../lib/range";
import {
  AGE_RANK_MAX,
  CLUB_DOWN,
  CLUB_MAX_TOTAL,
  CLUB_STATS,
  IV_AVERAGE,
  IV_MAX,
  IV_STEP,
  IV_TOTAL,
  LEVEL_MAX,
  STAT_NAMES,
  computeStats,
  guessIv,
  ivPoints,
  ivProblem,
  statRanges,
  withEquip,
} from "../lib/stats";
import { Combo, type ComboOption } from "./Combo";
import { YokaiFinder } from "./YokaiFinder";
import { YOKAI_OPTIONS } from "../lib/yokaiOptions";
import { NO_FILTER, filterCount, matchesFilter, type YokaiFilter } from "../lib/yokaiFilter";

const oneLine = (s: string | undefined, n = 40) => {
  const t = (s ?? "").replace(/\s+/g, "");
  return t.length > n ? t.slice(0, n) + "…" : t;
};

const ITEM_OPTIONS: ComboOption[] = [
  ...SOULS.map((s) => ({ key: "s:" + s.name, label: s.name, sub: oneLine(s.desc), search: [...(s.tags ?? []), s.desc] })),
  ...EQUIPMENT.map((e) => {
    const b = e.bonus
      .map((v, i) => (v ? `${STAT_NAMES[i + 1]}${v > 0 ? "+" : ""}${v}` : ""))
      .filter(Boolean)
      .join(" ");
    return { key: "e:" + e.name, label: e.name, sub: [b, oneLine(e.desc, 24)].filter(Boolean).join("／"), search: [e.desc] };
  }),
];

const nameOptions = (names: string[], withDesc = false): ComboOption[] =>
  names.map((n) => ({ key: n, label: n, sub: withDesc ? oneLine(SKILL_DESC[n]) : undefined, search: withDesc ? [SKILL_DESC[n] ?? ""] : [] }));
const SKILL_OPTIONS = nameOptions(ALL_SKILLS, true);
const TECH_OPTIONS = nameOptions(ALL_TECHNIQUES);
const SOULT_OPTIONS = nameOptions(ALL_SOULTIMATES);

/** +15・−8・±0 の書き方（HPは変わらないので「－」） */
const signed = (v: number, i: number) => (i === 0 ? "－" : v > 0 ? `+${v}` : v < 0 ? String(v) : "±0");
const signClass = (v: number) => (v > 0 ? "plus" : v < 0 ? "minus" : "zero");

/** そうびで増える（減る）数値の行。そうびで変わらないときは出さない */
function EquipRow({ bonus }: { bonus: number[] }) {
  if (!bonus.some(Boolean)) return null;
  return (
    <tr className="club-bonus equip-bonus">
      <th>そうび</th>
      {STAT_NAMES.map((n, i) => (
        <td key={n} className={signClass(bonus[i])}>
          {signed(bonus[i], i)}
        </td>
      ))}
    </tr>
  );
}

const clampInt = (v: string, min: number, max: number) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
};

interface Props {
  member: Member;
  slot: number;
  slotLabels: string[];
  onChange: (m: Member) => void;
  /** ほかの枠と入れ替える（スマホではドラッグできないので） */
  onMove: (target: number) => void;
}

export function MemberEditor({ member: m, slot, slotLabels, onChange, onMove }: Props) {
  const y = yokaiById(m.yokaiId);
  const set = (patch: Partial<Member>) => onChange({ ...m, ...patch });
  const slotLabel = slotLabels[slot];
  const pickYokai = (ny: Yokai | undefined) => onChange(fitEquips({ ...m, yokaiId: ny?.id ?? null }, ny));

  // 絞り込みの条件。枠を切り替えても残す（同じ条件で何匹か選べるように）
  const [filter, setFilter] = useState<YokaiFilter>(NO_FILTER);
  const filtering = filterCount(filter) > 0;
  const yokaiOptions = useMemo(
    () =>
      filtering
        ? YOKAI_OPTIONS.filter((o) => {
            const oy = yokaiById(Number(o.key));
            return !!oy && matchesFilter(oy, filter);
          })
        : YOKAI_OPTIONS,
    [filter, filtering],
  );

  return (
    <section className="panel member-editor" aria-label={`${slotLabel}の編集`}>
      <div className="panel-head">
        <h2>{slotLabel}</h2>
        {y && (
          <div className="row">
            <select aria-label="入れ替え先" value="" onChange={(e) => e.target.value !== "" && onMove(Number(e.target.value))}>
              <option value="">入れ替え…</option>
              {slotLabels.map((l, i) =>
                i === slot ? null : (
                  <option key={i} value={i}>
                    {l}と入れ替え
                  </option>
                ),
              )}
            </select>
            <button type="button" className="btn ghost small" onClick={() => onChange(newMember())}>
              空にする
            </button>
          </div>
        )}
      </div>

      <label className="field">
        <span>妖怪</span>
        <Combo
          ariaLabel="妖怪を選ぶ"
          value={displayName(y)}
          options={yokaiOptions}
          placeholder={filtering ? "条件に合う妖怪から、名前・読みで探す" : "名前・読みで探す（例：じくう、マイニャン）"}
          onPick={(o) => pickYokai(yokaiById(Number(o.key)))}
          onClear={() => onChange(newMember())}
        />
      </label>
      <YokaiFinder filter={filter} onFilter={setFilter} currentId={m.yokaiId} onPick={pickYokai} />

      {y && <YokaiFacts y={y} m={m} />}

      {y && (
        <>
          <div className="row">
            <label className="field narrow">
              <span>レベル</span>
              <input type="number" min={1} max={LEVEL_MAX} value={m.level} onChange={(e) => set({ level: clampInt(e.target.value, 1, LEVEL_MAX) })} />
            </label>
            <label className="field narrow">
              <span>アゲランク</span>
              <select value={m.ageRank} onChange={(e) => set({ ageRank: Number(e.target.value) })}>
                {Array.from({ length: AGE_RANK_MAX + 1 }, (_, i) => (
                  <option key={i} value={i}>
                    {i === 0 ? "なし" : `${i}回`}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {isMyNyan(y) ? <MyNyanStats m={m} onChange={onChange} /> : <StatsBlock y={y} m={m} onChange={onChange} />}

          {isMyNyan(y) && m.custom && (
            <div className="mynyan">
              <h3>マイニャンのカスタム</h3>
              <div className="row wrap">
                <label className="field narrow">
                  <span>種族</span>
                  <select value={m.custom.tribe} onChange={(e) => set({ custom: { ...m.custom!, tribe: e.target.value } })}>
                    <option value="">（選ぶ）</option>
                    {TRIBES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>能力の型（ニャン輩）</span>
                  <select value={m.custom.style} onChange={(e) => set({ custom: { ...m.custom!, style: e.target.value } })}>
                    <option value="">（選ぶ）</option>
                    {NYANPAI.map((n) => (
                      <option key={n.name} value={n.name}>
                        {n.name}（{profileText(n.profile) || "±0"}）
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {(
                [
                  ["skill", "スキル", SKILL_OPTIONS],
                  ["technique", "ようじゅつ", TECH_OPTIONS],
                  ["soultimate", "ひっさつ", SOULT_OPTIONS],
                ] as const
              ).map(([k, label, opts]) => (
                <label className="field" key={k}>
                  <span>{label}</span>
                  <Combo
                    ariaLabel={`マイニャンの${label}`}
                    value={m.custom![k]}
                    options={opts}
                    placeholder={`${label}を選ぶ`}
                    onPick={(o) => set({ custom: { ...m.custom!, [k]: o.label } })}
                    onFree={(t) => set({ custom: { ...m.custom!, [k]: t } })}
                    onClear={() => set({ custom: { ...m.custom!, [k]: "" } })}
                  />
                  {k === "skill" && SKILL_DESC[m.custom![k]] && <small className="desc">{SKILL_DESC[m.custom![k]]}</small>}
                </label>
              ))}
            </div>
          )}

          <h3>そうび</h3>
          {m.equips.map((e, i) => (
            <label className="field" key={i}>
              <span>{m.equips.length > 1 ? `そうび${i + 1}` : "そうび"}</span>
              <Combo
                ariaLabel={`そうび${i + 1}`}
                value={e}
                options={ITEM_OPTIONS}
                placeholder="魂・そうびを探す（例：チャージ、我慢、果実）"
                onPick={(o) => set({ equips: m.equips.map((x, j) => (j === i ? o.label : x)) })}
                onFree={(t) => set({ equips: m.equips.map((x, j) => (j === i ? t : x)) })}
                onClear={() => set({ equips: m.equips.map((x, j) => (j === i ? "" : x)) })}
              />
              {itemDesc(e) && <small className="desc">{itemDesc(e)}</small>}
            </label>
          ))}

          <h3>
            わざ<small className="h3-note">威力は技レベル10のとき</small>
          </h3>
          <dl className="moves">
            <dt>こうげき</dt>
            <dd>
              {y.attack}
              <Power text={powerText(y.moves?.attack)} />
            </dd>
            {!isMyNyan(y) && (
              <>
                <dt>ようじゅつ</dt>
                <dd>
                  {y.technique}
                  <Power text={powerText(y.moves?.technique)} />
                </dd>
              </>
            )}
            <dt>とりつき</dt>
            <dd>{y.inspirit}</dd>
            {!isMyNyan(y) && (
              <>
                <dt>ひっさつ</dt>
                <dd>
                  {y.soultimate}
                  <Power text={powerText(y.moves?.soultimate)} />
                  {y.range && <RangeGrid mask={y.range} />}
                </dd>
                <dt>スキル</dt>
                <dd>
                  {y.skill}
                  {SKILL_DESC[y.skill] && <small className="desc">{SKILL_DESC[y.skill]}</small>}
                </dd>
              </>
            )}
          </dl>
          {(y.moves || y.range) && (
            <p className="hint">
              技レベル10のときの威力と必殺技の範囲は、ゲーム攻略情報 GAME-e のデータです（GAME-e に無いものやちがうものの一部は、ゲームで確かめた値にしています）。「（推定）」は、Lv10 の威力が分からないひっさつに、Lv1 の威力・回数・種類が同じ技の Lv10 を当てはめた値です。Lv10 の威力が分からない技は、攻略大百科の Lv1 の威力に「（Lv1）」を付けて出しています。範囲の図は下が前です（図が無いものは、GAME-e にも範囲が載っていません）。
            </p>
          )}

          <label className="field">
            <span>ひとこと</span>
            <input value={m.note} maxLength={200} placeholder="役割など（例：サドン要員）" onChange={(e) => set({ note: e.target.value })} />
          </label>
        </>
      )}
    </section>
  );
}

const Power = ({ text }: { text: string }) => (text ? <span className="power">{text}</span> : null);

/** 必殺技の範囲（3×3、下が前）を小さな図と呼び方で見せる */
function RangeGrid({ mask }: { mask: string }) {
  const name = RANGE_NAMES[mask];
  return (
    <span className="move-range">
      <span className="range-grid" role="img" aria-label={`必殺技の範囲：${name ?? "図のとおり"}`} title="必殺技の範囲（下が前）">
        {[...mask].map((c, i) => (
          <span key={i} className={c === "1" ? "on" : undefined} />
        ))}
      </span>
      <span className="range-name">範囲：{name ?? "図のとおり"}</span>
    </span>
  );
}

/** ランク・種族・とくい／ニガテ・装備枠・移動待機時間 */
function YokaiFacts({ y, m }: { y: Yokai; m: Member }) {
  const rank = currentRank(y, m.ageRank);
  const tribe = tribeOf(m, y);
  const parts: { k: string; v: string }[] = [];
  if (rank) parts.push({ k: "ランク", v: m.ageRank && rank !== y.rank ? `${rank}（もとは${y.rank}）` : rank });
  if (tribe) parts.push({ k: "種族", v: tribe });
  if (!isMyNyan(y) && (y.strong?.length || y.weak?.length)) {
    parts.push({ k: "とくい", v: y.strong?.join("・") || "なし" }, { k: "ニガテ", v: y.weak?.join("・") || "なし" });
  }
  if (y.equipSlots) parts.push({ k: "そうび", v: `${y.equipSlots}つ` });
  if (y.wait) parts.push({ k: "待機時間", v: String(y.wait) });
  if (!parts.length) return null;
  return (
    <dl className="facts">
      {parts.map((p) => (
        <div key={p.k}>
          <dt>{p.k}</dt>
          <dd>{p.v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** マイニャンは種族値が決まっていないので、ステータス画面の数値をそのまま入れる */
function MyNyanStats({ m, onChange }: { m: Member; onChange: (m: Member) => void }) {
  const c = m.custom;
  if (!c) return null;
  const eq = equipBonus(m.equips);
  const hasEquip = eq.some(Boolean);
  const setStat = (i: number, v: string) => {
    const stats = [...(c.stats ?? [0, 0, 0, 0, 0])];
    stats[i] = clampInt(v, 0, 9999);
    onChange({ ...m, custom: { ...c, stats } });
  };
  return (
    <div className="stats-block">
      <table className="stats-table">
        <thead>
          <tr>
            <th />
            {STAT_NAMES.map((n) => (
              <th key={n}>{n}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>{hasEquip ? "そうびなし" : "ステータス"}</th>
            {STAT_NAMES.map((n, i) => (
              <td key={n}>
                <input
                  type="number"
                  aria-label={`マイニャンの${n}`}
                  min={0}
                  value={c.stats ? c.stats[i] : ""}
                  placeholder="-"
                  onChange={(e) => setStat(i, e.target.value)}
                />
              </td>
            ))}
          </tr>
          <EquipRow bonus={eq} />
          {hasEquip && (
            <tr className="result">
              <th>ステータス</th>
              {STAT_NAMES.map((n, i) => (
                <td key={n}>{c.stats ? withEquip(c.stats[i], eq[i]) : "-"}</td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
      <div className="iv-status">
        <span className="muted">
          マイニャンはステータスを計算できないので、ゲームのステータス画面の数値を入れてください。うでわなどのそうびは外したときの数値を入れます（そうび欄のぶんはここで足します）。
        </span>
        {c.stats && (
          <button type="button" className="btn ghost small" onClick={() => onChange({ ...m, custom: { ...c, stats: null } })}>
            数値を消す
          </button>
        )}
      </div>
    </div>
  );
}

function StatsBlock({ y, m, onChange }: { y: Yokai; m: Member; onChange: (m: Member) => void }) {
  const input = useMemo(() => memberStatInput(m), [m]);
  const stats = m.iv ? computeStats(y, input, m.iv) : null;
  const ranges = useMemo(() => statRanges(y, input), [y, input]);
  const bonus = input.sports;
  const isAverage = !!m.iv && m.iv.every((v, i) => v === IV_AVERAGE[i]);
  const left = CLUB_MAX_TOTAL - m.club.reduce((a, b) => a + b, 0);
  const problem = m.iv ? ivProblem(m.iv) : null;
  const [guessOpen, setGuessOpen] = useState(false);

  const setIv = (i: number, v: string) => {
    const iv = [...(m.iv ?? [0, 0, 0, 0, 0])];
    iv[i] = clampInt(v, 0, IV_MAX[i]);
    onChange({ ...m, iv });
  };
  const stepClub = (i: number, d: number) => {
    const club = [...m.club];
    club[i] = Math.max(0, club[i] + d);
    if (d > 0 && left <= 0) return;
    onChange({ ...m, club });
  };

  return (
    <div className="stats-block">
      <table className="stats-table">
        <thead>
          <tr>
            <th />
            {STAT_NAMES.map((n) => (
              <th key={n}>{n}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="result">
            <th>ステータス</th>
            {STAT_NAMES.map((n, i) => (
              <td key={n}>{stats ? stats[i] : <span className="range">{ranges[i][0]}〜{ranges[i][1]}</span>}</td>
            ))}
          </tr>
          <tr>
            <th>個体値</th>
            {STAT_NAMES.map((n, i) => (
              <td key={n}>
                <input
                  type="number"
                  aria-label={`${n}の個体値`}
                  min={0}
                  max={IV_MAX[i]}
                  step={IV_STEP[i]}
                  value={m.iv ? m.iv[i] : ""}
                  placeholder="-"
                  onChange={(e) => setIv(i, e.target.value)}
                />
              </td>
            ))}
          </tr>
          <tr className="club-bonus">
            <th>スポクラ</th>
            {STAT_NAMES.map((n, i) => (
              <td key={n} className={signClass(bonus[i])}>
                {signed(bonus[i], i)}
              </td>
            ))}
          </tr>
          <EquipRow bonus={input.equip ?? [0, 0, 0, 0, 0]} />
        </tbody>
      </table>
      <div className="club" role="group" aria-label="スポーツクラブ">
        <span className="club-title">
          スポーツクラブ <span className="muted">あと{left}段階</span>
        </span>
        {CLUB_STATS.map((s, i) => (
          <span className="club-item" key={s}>
            <span className="club-name" title={`1段階で ${STAT_NAMES[s]}＋5・${STAT_NAMES[CLUB_DOWN[s]]}−2`}>
              {STAT_NAMES[s]}
            </span>
            <button type="button" className="btn ghost tiny" aria-label={`${STAT_NAMES[s]}を1段階下げる`} disabled={m.club[i] === 0} onClick={() => stepClub(i, -1)}>
              −
            </button>
            <span className="club-n" aria-label={`${STAT_NAMES[s]}の段階`}>{m.club[i]}</span>
            <button type="button" className="btn ghost tiny" aria-label={`${STAT_NAMES[s]}を1段階上げる`} disabled={left <= 0} onClick={() => stepClub(i, 1)}>
              ＋
            </button>
          </span>
        ))}
      </div>
      <div className="iv-status">
        {m.iv ? (
          <span className={problem ? "warn" : "ok"}>{problem ?? `個体値OK（合計${IV_TOTAL}）`}</span>
        ) : (
          <span className="muted">個体値が未入力なので、ステータスは幅で出しています</span>
        )}
        {m.iv && problem && <span className="muted">いま {ivPoints(m.iv)}／{IV_TOTAL}</span>}
        <span className="spacer" />
        <button
          type="button"
          className="btn small"
          title="HP16・ちから8・ようりょく8・まもり8・すばやさ8 にします"
          disabled={isAverage}
          onClick={() => onChange({ ...m, iv: [...IV_AVERAGE] })}
        >
          個体値を平均にする
        </button>
        <button type="button" className="btn small" onClick={() => setGuessOpen((v) => !v)}>
          画面の数値から個体値を求める
        </button>
        {m.iv && (
          <button type="button" className="btn ghost small" onClick={() => onChange({ ...m, iv: null })}>
            個体値を消す
          </button>
        )}
      </div>
      {guessOpen && <GuessIv y={y} m={m} onApply={(iv) => onChange({ ...m, iv })} onClose={() => setGuessOpen(false)} />}
      <p className="hint">
        HPの個体値は2ずつ。個体値は HP÷2＋ちから＋ようりょく＋まもり＋すばやさ ＝ 40 になります。「個体値を平均にする」は、ゲームで出る個体値の平均（HP16・ほか8）にします。うでわ・ゆびわなどのそうびを選ぶと、その数値もステータスに足します。スポーツクラブは1段階で、ちから＋5・まもり−2／ようりょく＋5・すばやさ−2／まもり＋5・すばやさ−2／すばやさ＋5・まもり−2（HPは上げられません）。
      </p>
    </div>
  );
}

function GuessIv({ y, m, onApply, onClose }: { y: Yokai; m: Member; onApply: (iv: number[]) => void; onClose: () => void }) {
  const [shown, setShown] = useState<string[]>(["", "", "", "", ""]);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  const run = () => {
    const nums = shown.map((s) => parseInt(s, 10));
    if (nums.some((n) => !Number.isFinite(n))) {
      setMsg({ text: "5つとも入れてください", ok: false });
      return;
    }
    const g = guessIv(y, memberStatInput(m), nums);
    if (g.totalCombos === 0) {
      const bad = g.perStat.map((c, i) => (c.length ? "" : STAT_NAMES[i])).filter(Boolean);
      setMsg({
        text:
          "合う個体値が見つかりませんでした。" +
          (bad.length ? `${bad.join("・")}が合いません。` : "") +
          "レベル・アゲランク・スポーツクラブの段階・そうびが合っているか確かめてください。",
        ok: false,
      });
      return;
    }
    onApply(g.combos[0]);
    setMsg({
      text:
        g.totalCombos === 1
          ? "個体値が1通りに決まりました。"
          : `個体値の組み合わせが${g.totalCombos}通りありました。このレベルでは、どれでもステータスは同じです。`,
      ok: true,
    });
  };

  return (
    <div className="guess">
      <p className="hint">
        ゲームのステータス画面の数値を入れてください。先にレベル・アゲランク・スポーツクラブの段階と、うでわなどのそうびを、ゲームと同じにしておきます（そうびのぶんは引いて求めます）。
      </p>
      <div className="guess-inputs">
        {STAT_NAMES.map((n, i) => (
          <label key={n}>
            <span>{n}</span>
            <input
              type="number"
              aria-label={`画面の${n}`}
              value={shown[i]}
              onChange={(e) => setShown(shown.map((s, j) => (j === i ? e.target.value : s)))}
              onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && run()}
            />
          </label>
        ))}
      </div>
      <div className="row">
        <button type="button" className="btn primary small" onClick={run}>
          求める
        </button>
        <button type="button" className="btn ghost small" onClick={onClose}>
          閉じる
        </button>
      </div>
      {msg && <p className={msg.ok ? "ok" : "warn"}>{msg.text}</p>}
    </div>
  );
}
