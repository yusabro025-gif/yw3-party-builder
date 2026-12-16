import { Component, type ReactNode } from "react";

/** 画面の描画でエラーが起きても、まっ白にせず案内を出す（パーティはブラウザに保存済み） */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash" role="alert">
        <h1>表示中にエラーが起きました</h1>
        <p>作ったパーティはブラウザに保存されています。読み込み直すと、たいていは元に戻ります。</p>
        <button type="button" className="btn primary" onClick={() => location.reload()}>
          読み込み直す
        </button>
        <pre>{String(this.state.error.message)}</pre>
      </div>
    );
  }
}
