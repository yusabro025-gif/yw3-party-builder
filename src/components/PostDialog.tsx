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
  const [key, setKey] = useState(randomKey);
  const [agree, setAgree] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const count = party.members.filter((m) => m.yokaiId != null).length;
  const forms = activeFormations(party.members);
  const keyOk = key.length >= 6 && key.length <= 64;
  const canSend = agree && keyOk && count > 0 && party.name.trim().length > 0 && !sending;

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

      <label className="field">
        <span>削除用の合言葉（6文字以上）</span>
        <div className="row">
          <input value={key} maxLength={64} onChange={(e) => setKey(e.target.value)} aria-invalid={!keyOk} />
          <button type="button" className="btn small" onClick={() => setKey(randomKey())}>
            作り直す
          </button>
        </div>
      </label>
      <p className="hint">
        あとで投稿を消すときに使います。このブラウザにも覚えておくので、同じブラウザならそのまま消せます。ほかの端末から消すときのために、メモしておいてください。
      </p>

      <div className="post-rules">
        <p>
          投稿すると、パーティの中身（6体・そうび・個体値・得意／苦手・立ち回りのメモ）を、だれでも見られるようになります。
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
