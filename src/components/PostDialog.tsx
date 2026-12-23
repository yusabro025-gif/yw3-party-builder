// 「みんなに投稿」のダイアログ
import { useState } from "react";
import type { Party } from "../types";
import { activeFormations } from "../lib/formation";
import { createPost, randomKey, rememberMyPost } from "../lib/posts";
import { Modal } from "./Dialogs";

interface Props {
  party: Party;
  onChange: (patch: Partial<Party>) => void;
  onClose: () => void;
  onPosted: (id: string) => void;
}

export function PostDialog({ party, onChange, onClose, onPosted }: Props) {
  // 編集・削除用の鍵。サイトが自動で作り、このブラウザだけが覚える（画面には出さない）
  const [key] = useState(() => randomKey(16));
  const [agree, setAgree] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const count = party.members.filter((m) => m.yokaiId != null).length;
  const forms = activeFormations(party.members);
  const canSend = agree && count > 0 && party.name.trim().length > 0 && !sending;

  const send = async () => {
    setSending(true);
    setError("");
    try {
      const id = await createPost(party, key);
      rememberMyPost({ id, key, name: party.name, at: Date.now() });
      onPosted(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "投稿できませんでした");
      setSending(false);
    }
  };

  return (
    <Modal title="みんなに投稿" onClose={onClose}>
      <dl className="post-summary">
        <div>
          <dt>パーティ名</dt>
          <dd>{party.name || "（未入力）"}</dd>
        </div>
        <div>
          <dt>ジャンル</dt>
          <dd>{party.genre || "なし"}</dd>
        </div>
        <div>
          <dt>妖怪</dt>
          <dd>
            {count}体{count < 6 && <span className="muted">（6体そろっていなくても投稿できます）</span>}
          </dd>
        </div>
        <div>
          <dt>陣</dt>
          <dd>{forms.length ? forms.map((f) => f.name).join("・") : "なし"}</dd>
        </div>
      </dl>

      <label className="field">
        <span>作った人（ニックネーム。空なら「名無し」）</span>
        <input value={party.author} maxLength={30} placeholder="ニックネーム" onChange={(e) => onChange({ author: e.target.value })} />
      </label>

      <p className="hint">
        投稿したあとは、このブラウザから投稿を開くと「投稿を更新」（編集）と「投稿を削除」ができます。ブラウザのデータを消すとできなくなるので、ほかの端末で編集したいときや、バックアップには「ファイルに書き出す」を使ってください（編集用の鍵も一緒に書き出されます）。
      </p>

      <div className="post-rules">
        <p>
          投稿すると、パーティの中身（6体・そうび・個体値・初期位置・得意／苦手・立ち回りのメモ）を、だれでも見られるようになります。
        </p>
        <ul>
          <li>悪口や、ほかの人がいやな気持ちになる言葉は書かないでください</li>
          <li>本名・住所・連絡先などの個人情報は書かないでください</li>
          <li>ふさわしくない投稿は、管理者が消すことがあります</li>
        </ul>
        <label className="check">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          上のことを読んで、投稿します
        </label>
      </div>

      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button type="button" className="btn primary" onClick={send} disabled={!canSend}>
          {sending ? "投稿しています…" : "投稿する"}
        </button>
        <button type="button" className="btn ghost" onClick={onClose}>
          やめる
        </button>
      </div>
    </Modal>
  );
}
