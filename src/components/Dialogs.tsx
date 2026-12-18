import { useEffect, useRef, type ReactNode } from "react";
import type { Party } from "../types";
import { downloadCanvas, drawPartyImage } from "../lib/partyImage";
import { DATA_CREDIT, DISCLAIMER, GAMEE_CREDIT, GAMEPEDIA_CREDIT, TOGENYAN_MIT } from "../credits";

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} className={`modal ${wide ? "wide" : ""}`} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="modal-head">
        <h2>{title}</h2>
        <button type="button" className="btn ghost small" onClick={onClose} aria-label="閉じる">
          ×
        </button>
      </div>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}

export function ImageDialog({ party, onClose }: { party: Party; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvas.current) return;
    const c = canvas.current;
    // 日本語フォントが読み込まれてから描く
    document.fonts.ready.then(() => drawPartyImage(c, party));
  }, [party]);
  return (
    <Modal title="パーティ画像" onClose={onClose} wide>
      <canvas ref={canvas} className="image-preview" />
      <div className="row">
        <button type="button" className="btn primary" onClick={() => canvas.current && downloadCanvas(canvas.current, party.name)}>
          PNGで保存（1920×1080）
        </button>
        <span className="hint">動画（16:9）やXにそのまま貼れる大きさです。</span>
      </div>
    </Modal>
  );
}

export function CreditsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="このツールについて" onClose={onClose}>
      <p>{DISCLAIMER}</p>
      <h3>{DATA_CREDIT.title}</h3>
      <p>
        <a href={DATA_CREDIT.url} target="_blank" rel="noreferrer">
          {DATA_CREDIT.author}
        </a>
        <br />
        {DATA_CREDIT.note}
      </p>
      <p className="hint">
        ステータスは、レベル・個体値・スポーツクラブの段階・アゲランクの回数から計算し、うでわ・ゆびわなどのそうびの数値を足しています。性格による補正は入れていません。マイニャンは計算できないので、ゲームの画面の数値（そうびを外したとき）を入れる形です。
      </p>
      <h3>{GAMEPEDIA_CREDIT.title}</h3>
      <p>
        <a href={GAMEPEDIA_CREDIT.url} target="_blank" rel="noreferrer">
          {GAMEPEDIA_CREDIT.author}
        </a>
        <br />
        {GAMEPEDIA_CREDIT.note}
      </p>
      <h3>{GAMEE_CREDIT.title}</h3>
      <p>
        <a href={GAMEE_CREDIT.url} target="_blank" rel="noreferrer">
          {GAMEE_CREDIT.author}
        </a>
        <br />
        {GAMEE_CREDIT.note}
      </p>
      <h3>みんなのパーティ（投稿）について</h3>
      <ul className="about-list">
        <li>投稿したパーティ（6体・そうび・個体値・得意／苦手・立ち回りのメモ）は、だれでも見られます。保存先は Supabase です。</li>
        <li>
          投稿した人は、投稿したブラウザから投稿を編集・削除できます。そのための鍵はサイトが自動で作ってブラウザに覚えさせ、サーバーには元に戻せない形（ハッシュ）で保存します。編集した投稿には「編集済み」と出ます（いいね・評価・コメントは残ります）。
        </li>
        <li>
          連投の制限と、いいね・評価・通報の重複を防ぐため、接続元（IPアドレス）を秘密の値と混ぜたハッシュにして記録します。IPアドレスそのものは保存しません（連投の記録は1日で消します）。コメントには、同じ人の荒らしをまとめて隠せるよう、このハッシュを残します。
        </li>
        <li>いいねは、同じ接続元から1つの投稿に1回までです。同じ回線（家のWi-Fiなど）の人どうしは、まとめて1回と数えられます。</li>
        <li>星の評価（1〜5）は、いいねとは別に数えます。同じ接続元から1つの投稿に1つで、つけ直すと置きかわります。</li>
        <li>ふさわしくない投稿は、管理者が消すことがあります。ちがう3人から通報された投稿は、管理者が確認するまで一覧から隠れます。</li>
        <li>
          コメントは、だれでも読めます。リンク（URL）は書けません。自分のコメントは書いたブラウザから、投稿した人は自分の投稿へのコメントを消せます。ちがう3人から通報されたコメントは見えなくなります。
        </li>
        <li>自分で作ったパーティそのものは、このブラウザの中だけに保存され、投稿しない限りどこにも送られません。</li>
      </ul>
      <h3>ライセンス</h3>
      <pre className="license">{TOGENYAN_MIT}</pre>
    </Modal>
  );
}
