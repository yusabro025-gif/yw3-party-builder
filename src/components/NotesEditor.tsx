import type { Party } from "../types";
import { GENRE_SUGGESTIONS } from "../lib/data";

interface Props {
  party: Party;
  onChange: (patch: Partial<Party>) => void;
}

const append = (text: string, word: string) => {
  const parts = text.split(/[、,，・]\s*/).map((s) => s.trim()).filter(Boolean);
  return parts.includes(word) ? text : [...parts, word].join("、");
};

export function NotesEditor({ party, onChange }: Props) {
  const box = (key: "strong" | "weak", label: string, placeholder: string) => (
    <label className="field">
      <span>{label}</span>
      <textarea rows={2} maxLength={500} value={party[key]} placeholder={placeholder} onChange={(e) => onChange({ [key]: e.target.value })} />
      <span className="chips">
        {GENRE_SUGGESTIONS.map((g) => (
          <button type="button" key={g} className="chip" onClick={() => onChange({ [key]: append(party[key], g) })}>
            ＋{g}
          </button>
        ))}
      </span>
    </label>
  );
  return (
    <section className="panel notes" aria-label="得意・苦手のメモ">
      <h2>得意・苦手のメモ</h2>
      <div className="notes-grid">
        {box("strong", "得意な相手", "例：時空犬、チャージパ")}
        {box("weak", "苦手な相手", "例：物理主体のごり押し")}
      </div>
      <label className="field">
        <span>立ち回りのメモ</span>
        <textarea
          rows={4}
          maxLength={2000}
          value={party.memo}
          placeholder="例：サドンデスまで粘って、時空神エンマの全体必殺で処理する"
          onChange={(e) => onChange({ memo: e.target.value })}
        />
      </label>
    </section>
  );
}
