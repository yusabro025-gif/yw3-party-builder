import { useEffect, useRef, type ReactNode } from "react";
import type { Party } from "../types";
import { downloadCanvas, drawPartyImage } from "../lib/partyImage";
import { DATA_CREDIT, DISCLAIMER, GAMEPEDIA_CREDIT, TOGENYAN_MIT } from "../credits";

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
        ステータスは、レベル・個体値・スポーツクラブの段階・アゲランクの回数から計算しています。性格による補正は入れていません。マイニャンは計算できないので、ゲームの画面の数値を入れる形です。
      </p>
      <h3>{GAMEPEDIA_CREDIT.title}</h3>
      <p>
        <a href={GAMEPEDIA_CREDIT.url} target="_blank" rel="noreferrer">
          {GAMEPEDIA_CREDIT.author}
        </a>
        <br />
        {GAMEPEDIA_CREDIT.note}
      </p>
      <h3>みんなのパーティ（投稿）について</h3>
      <ul className="about-list">
        <li>投稿したパーティ（6体・そうび・個体値・得意／苦手・立ち回りのメモ）は、だれでも見られます。保存先は Supabase です。</li>
        <li>削除用の合言葉は、元に戻せない形（ハッシュ）にして保存します。</li>
        <li>連投を防ぐため、接続元（IPアドレス）を元に戻せない形にして、1日だけ記録します。IPアドレスそのものは保存しません。</li>
        <li>ふさわしくない投稿は、管理者が消すことがあります。</li>
        <li>自分で作ったパーティそのものは、このブラウザの中だけに保存され、投稿しない限りどこにも送られません。</li>
      </ul>
      <h3>ライセンス</h3>
      <pre className="license">{TOGENYAN_MIT}</pre>
    </Modal>
  );
}
