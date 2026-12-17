import { useRef } from "react";
import type { Party } from "../types";
import { displayName, yokaiById } from "../lib/data";

interface Props {
  parties: Party[];
  currentId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
}

export function PartyList({ parties, currentId, onSelect, onNew, onDuplicate, onDelete, onExport, onImport }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const sorted = [...parties].sort((a, b) => b.updatedAt - a.updatedAt);
  return (
    <aside className="sidebar" aria-label="保存したパーティ">
      <div className="sidebar-head">
        <h2>保存したパーティ</h2>
        <span className="muted">{parties.length}件</span>
      </div>
      <div className="row wrap">
        <button type="button" className="btn primary small" onClick={onNew}>
          ＋ 新しく作る
        </button>
        <button type="button" className="btn small" onClick={onDuplicate} disabled={!currentId}>
          複製
        </button>
        <button type="button" className="btn ghost small danger" onClick={onDelete} disabled={!currentId}>
          削除
        </button>
      </div>
      <ul className="party-list">
        {sorted.map((p) => (
          <li key={p.id}>
            <button type="button" className={p.id === currentId ? "active" : ""} onClick={() => onSelect(p.id)}>
              <span className="pl-name">
                {p.genre && <span className="genre-chip">{p.genre}</span>}
                {p.name}
              </span>
              <span className="pl-members">
                {p.members
                  .map((m) => displayName(yokaiById(m.yokaiId)))
                  .filter(Boolean)
                  .join("・") || "（まだ空です）"}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="sidebar-foot">
        <p className="hint">
          パーティは、このブラウザの中に自動で保存されます。ほかのパソコンに移すときや、バックアップには、ファイルに書き出してください。自分の投稿を編集・削除するための鍵も一緒に入るので、書き出したファイルは人に渡さないでください。
        </p>
        <div className="row wrap">
          <button type="button" className="btn small" onClick={onExport} disabled={!parties.length}>
            ファイルに書き出す
          </button>
          <button type="button" className="btn small" onClick={() => fileRef.current?.click()}>
            ファイルから読み込む
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImport(f);
              e.target.value = "";
            }}
          />
        </div>
      </div>
    </aside>
  );
}
