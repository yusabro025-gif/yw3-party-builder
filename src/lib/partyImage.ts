// パーティ画像を 1920×1080 の PNG に描く。動画やXに貼る用。
// 載せるもの：パーティ名・ジャンル・作者・発動している陣・6体（ランク・種族・そうび）・メインの初期位置（決めたときだけ）・得意／苦手。ステータスの数値は載せない。
import type { Member, Party } from "../types";
import { currentRank, displayName, isMyNyan, tribeOf, yokaiById } from "./data";
import { activeFormations, type Formation } from "./formation";
import { POSITION_NUMBERS, hasPositions } from "./position";

export const IMAGE_W = 1920;
export const IMAGE_H = 1080;
const FONT = '"Yu Gothic UI", "Yu Gothic", "Hiragino Sans", "Meiryo", "Noto Sans JP", sans-serif';

const C = {
  bg1: "#0b1020",
  bg2: "#1b2347",
  accent: "#ff6a3d",
  gold: "#ffd76a",
  white: "#ffffff",
  dim: "rgba(255,255,255,0.55)",
  faint: "rgba(255,255,255,0.32)",
  card: "rgba(255,255,255,0.06)",
  cardLine: "rgba(255,255,255,0.12)",
  main: "#ff6a3d",
  sub: "#7d8bd1",
  good: "#3ccf7a",
  bad: "#ff5a5a",
};

/** 種族の色（見分けやすさのため。ゲームの色合いに近づけている） */
export const TRIBE_COLORS: Record<string, string> = {
  イサマシ: "#e5483a",
  フシギ: "#e3b51b",
  ゴーケツ: "#ea8429",
  プリチー: "#ef6aa8",
  ポカポカ: "#45b65e",
  ウスラカゲ: "#3f80dc",
  ブキミー: "#9160d8",
  ニョロロン: "#22b0b4",
  エンマ: "#c8a03a",
};
const tribeColor = (t: string | undefined) => (t && TRIBE_COLORS[t]) || "#7a8099";

const RANK_COLORS: Record<string, [string, string]> = {
  S: ["#ffe08a", "#d99a14"],
  A: ["#ff8a5c", "#d8461e"],
  B: ["#7fb0ff", "#3f6fd8"],
  C: ["#7fe0a0", "#2f9c5a"],
  D: ["#b9bfd6", "#6d7391"],
  E: ["#a9adbf", "#5c6078"],
};

function font(size: number, bold = false) {
  return `${bold ? "700" : "500"} ${size}px ${FONT}`;
}

/** 幅に収まるまで文字を小さくし、それでも無理なら末尾を「…」にする。使った大きさを返す */
function fitText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, size: number, minSize: number, bold = false) {
  let s = size;
  ctx.font = font(s, bold);
  while (ctx.measureText(text).width > maxW && s > minSize) {
    s -= 1;
    ctx.font = font(s, bold);
  }
  let t = text;
  if (ctx.measureText(t).width > maxW) {
    while (t.length > 1 && ctx.measureText(t + "…").width > maxW) t = t.slice(0, -1);
    t += "…";
  }
  ctx.fillText(t, x, y);
  return s;
}

/** 折り返して描く。描いた行数を返す */
function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lineH: number, maxLines: number) {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const ch of para) {
      if (ctx.measureText(line + ch).width > maxW) {
        lines.push(line);
        line = ch;
      } else line += ch;
    }
    lines.push(line);
  }
  const shown = lines.slice(0, maxLines);
  if (lines.length > maxLines) {
    let last = shown[maxLines - 1];
    while (last.length > 1 && ctx.measureText(last + "…").width > maxW) last = last.slice(0, -1);
    shown[maxLines - 1] = last + "…";
  }
  shown.forEach((l, i) => ctx.fillText(l, x, y + i * lineH));
  return shown.length;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 角丸の札（チップ）。描いた幅を返す */
function chip(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, bg: string, fg = C.white, size = 20) {
  ctx.font = font(size, true);
  const w = ctx.measureText(text).width + size * 1.2;
  const h = size + 14;
  ctx.fillStyle = bg;
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.fillText(text, x + size * 0.6, y + h / 2 + size * 0.36);
  return w;
}

function drawBackground(ctx: CanvasRenderingContext2D) {
  const g = ctx.createLinearGradient(0, 0, IMAGE_W, IMAGE_H);
  g.addColorStop(0, C.bg1);
  g.addColorStop(1, C.bg2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, IMAGE_W, IMAGE_H);
  // 左上と右下の淡い光
  const glow = (x: number, y: number, r: number, color: string) => {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, color);
    rg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, IMAGE_W, IMAGE_H);
  };
  glow(180, 80, 700, "rgba(255,106,61,0.16)");
  glow(1800, 1040, 800, "rgba(90,120,255,0.16)");
  // 斜めの帯
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.025)";
  ctx.beginPath();
  ctx.moveTo(1180, 0);
  ctx.lineTo(1560, 0);
  ctx.lineTo(980, IMAGE_H);
  ctx.lineTo(600, IMAGE_H);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // 上の細い線
  const line = ctx.createLinearGradient(0, 0, IMAGE_W, 0);
  line.addColorStop(0, C.accent);
  line.addColorStop(1, C.gold);
  ctx.fillStyle = line;
  ctx.fillRect(0, 0, IMAGE_W, 6);
}

/** 陣の札。右端を right に合わせて描き、左端の x を返す */
function drawFormation(ctx: CanvasRenderingContext2D, f: Formation, right: number, y: number, h: number) {
  ctx.font = font(40, true);
  const nameW = ctx.measureText(f.name).width;
  ctx.font = font(23, true);
  const effW = ctx.measureText(f.effect).width;
  const w = Math.max(nameW, effW) + 64;
  const x = right - w;
  const bg = ctx.createLinearGradient(x, y, x + w, y + h);
  if (f.isTrue) {
    bg.addColorStop(0, "rgba(255,215,106,0.30)");
    bg.addColorStop(1, "rgba(255,106,61,0.30)");
  } else {
    bg.addColorStop(0, "rgba(255,255,255,0.10)");
    bg.addColorStop(1, "rgba(255,255,255,0.04)");
  }
  ctx.fillStyle = bg;
  roundRect(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = f.isTrue ? C.gold : tribeColor(f.tribe);
  ctx.lineWidth = 3;
  ctx.stroke();
  // 種族の色の印
  ctx.fillStyle = tribeColor(f.tribe);
  roundRect(ctx, x + 18, y + 18, 8, h - 36, 4);
  ctx.fill();
  ctx.fillStyle = f.isTrue ? C.gold : C.white;
  ctx.font = font(40, true);
  ctx.fillText(f.name, x + 42, y + 56);
  ctx.fillStyle = f.isTrue ? "rgba(255,230,170,0.85)" : C.dim;
  ctx.font = font(23, true);
  ctx.fillText(f.effect, x + 42, y + h - 24);
  return x;
}

function drawRankBadge(ctx: CanvasRenderingContext2D, rank: string, cx: number, cy: number, r: number) {
  const [c1, c2] = RANK_COLORS[rank] ?? RANK_COLORS.E;
  const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  g.addColorStop(0, c1);
  g.addColorStop(1, c2);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.font = font(r * 1.15, true);
  ctx.textAlign = "center";
  ctx.fillText(rank, cx + 2, cy + r * 0.42 + 2);
  ctx.fillStyle = C.white;
  ctx.fillText(rank, cx, cy + r * 0.42);
  ctx.textAlign = "left";
}

function drawMember(ctx: CanvasRenderingContext2D, m: Member, x: number, y: number, w: number, h: number) {
  const yk = yokaiById(m.yokaiId);
  if (!yk) {
    roundRect(ctx, x, y, w, h, 20);
    ctx.setLineDash([10, 10]);
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = C.faint;
    ctx.font = font(28, true);
    ctx.textAlign = "center";
    ctx.fillText("空き", x + w / 2, y + h / 2 + 10);
    ctx.textAlign = "left";
    return;
  }
  const tribe = tribeOf(m, yk);
  const tc = tribeColor(tribe);
  // カード
  roundRect(ctx, x, y, w, h, 20);
  const bg = ctx.createLinearGradient(x, y, x + w, y + h);
  bg.addColorStop(0, "rgba(255,255,255,0.09)");
  bg.addColorStop(1, "rgba(255,255,255,0.03)");
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = C.cardLine;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // 種族の色の帯（左）と、うっすらした色
  ctx.save();
  roundRect(ctx, x, y, w, h, 20);
  ctx.clip();
  const tint = ctx.createLinearGradient(x, y, x + w * 0.7, y);
  tint.addColorStop(0, tc + "33");
  tint.addColorStop(1, tc + "00");
  ctx.fillStyle = tint;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = tc;
  ctx.fillRect(x, y, 8, h);
  ctx.restore();

  const pad = 30;
  const left = x + pad + 4;
  // ランク
  const rank = currentRank(yk, m.ageRank);
  if (rank) drawRankBadge(ctx, rank, x + w - pad - 30, y + pad + 30, 30);
  // 種族・Lv・アゲランク・マイニャンの型
  let cx = left;
  if (tribe) cx += chip(ctx, tribe, cx, y + 26, tc, C.white, 19) + 10;
  cx += chip(ctx, `Lv${m.level}`, cx, y + 26, "rgba(255,255,255,0.12)", C.white, 19) + 10;
  if (m.ageRank > 0) cx += chip(ctx, `アゲ+${m.ageRank}`, cx, y + 26, "rgba(255,106,61,0.25)", "#ffb59a", 19) + 10;
  if (isMyNyan(yk) && m.custom?.style) chip(ctx, `${m.custom.style}型`, cx, y + 26, "rgba(255,255,255,0.12)", C.white, 19);
  // 名前
  ctx.fillStyle = C.white;
  fitText(ctx, displayName(yk), left, y + 118, w - pad * 2 - 80, 46, 26, true);
  // 区切り線
  ctx.fillStyle = "rgba(255,255,255,0.10)";
  ctx.fillRect(left, y + 138, w - pad * 2 - 4, 2);

  // そうび（マイニャンはスキル・ようじゅつ・ひっさつも）
  const rows: [string, string][] = [];
  if (isMyNyan(yk) && m.custom) {
    rows.push(["スキル", m.custom.skill], ["ようじゅつ", m.custom.technique], ["ひっさつ", m.custom.soultimate]);
  }
  m.equips.forEach((e, i) => rows.push([m.equips.length > 1 ? `そうび${i + 1}` : "そうび", e]));
  const many = rows.length > 2;
  const lineH = many ? 31 : rows.length === 2 ? 48 : 52;
  const size = many ? 23 : rows.length === 2 ? 32 : 36;
  const labelW = many ? 110 : 100;
  // 区切り線から下の空きの、まん中にそろえる
  const areaTop = y + 140;
  const areaBottom = y + h - (m.note ? 46 : 14);
  let ly = areaTop + (areaBottom - areaTop - lineH * rows.length) / 2 + lineH * 0.72;
  for (const [label, val] of rows) {
    ctx.fillStyle = C.faint;
    ctx.font = font(many ? 16 : 18, true);
    ctx.fillText(label, left, ly - 3);
    ctx.fillStyle = val ? C.white : C.faint;
    fitText(ctx, val || "なし", left + labelW, ly, w - pad * 2 - labelW - 4, size, 15, true);
    ly += lineH;
  }
  // ひとこと
  if (m.note) {
    ctx.fillStyle = C.dim;
    fitText(ctx, `“${m.note}”`, left, y + h - 22, w - pad * 2 - 4, 19, 14);
  }
}

/** メインの初期位置：左に 3×3 の盤面（選んだマスが赤）、右に「番号 妖怪名」 */
function drawPositions(ctx: CanvasRenderingContext2D, p: Party, x: number, y: number, w: number, h: number) {
  roundRect(ctx, x, y, w, h, 18);
  ctx.fillStyle = C.card;
  ctx.fill();
  ctx.strokeStyle = C.cardLine;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const pad = 12;
  const bs = h - pad * 2;
  const gap = 5;
  const frame = 7;
  const cell = (bs - frame * 2 - gap * 2) / 3;
  roundRect(ctx, x + pad, y + pad, bs, bs, 10);
  ctx.fillStyle = "#54403f";
  ctx.fill();
  ctx.strokeStyle = "#f0a5a5";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.textAlign = "center";
  for (const n of POSITION_NUMBERS) {
    const cx = x + pad + frame + ((n - 1) % 3) * (cell + gap);
    const cy = y + pad + frame + Math.floor((n - 1) / 3) * (cell + gap);
    const on = p.positions.includes(n);
    roundRect(ctx, cx, cy, cell, cell, 6);
    ctx.fillStyle = on ? "#e3141f" : "#eeaaab";
    ctx.fill();
    ctx.fillStyle = on ? C.white : "rgba(84,64,63,0.6)";
    ctx.font = font(on ? 25 : 19, true);
    ctx.fillText(String(n), cx + cell / 2, cy + cell / 2 + (on ? 9 : 7));
  }
  ctx.textAlign = "left";

  const tx = x + pad + bs + 20;
  ctx.fillStyle = "#ff8a84";
  ctx.font = font(20, true);
  ctx.fillText("初期位置", tx, y + 34);
  p.positions.forEach((n, i) => {
    const ly = y + 66 + i * 32;
    ctx.fillStyle = n ? C.white : C.faint;
    ctx.font = font(23, true);
    ctx.fillText(n ? String(n) : "–", tx, ly);
    fitText(ctx, displayName(yokaiById(p.members[i].yokaiId)) || `メイン${i + 1}`, tx + 28, ly, x + w - tx - 28 - 14, 23, 14, true);
  });
}

export function drawPartyImage(canvas: HTMLCanvasElement, p: Party) {
  canvas.width = IMAGE_W;
  canvas.height = IMAGE_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.textBaseline = "alphabetic";
  drawBackground(ctx);

  const L = 72;
  const R = IMAGE_W - 72;

  // 右上：発動している陣
  const formations = activeFormations(p.members);
  let headRight = R;
  // 右から描くので、読む順（左→右）が数の多い順になるよう逆にする
  for (const f of [...formations].reverse()) headRight = drawFormation(ctx, f, headRight, 52, 116) - 18;

  // 左上：ジャンル・パーティ名・作者
  const headW = headRight - L - 24;
  const ty = 64;
  if (p.genre) chip(ctx, p.genre, L, ty, C.accent, C.white, 24);
  ctx.fillStyle = C.white;
  fitText(ctx, p.name, L, p.genre ? 172 : 136, headW, 64, 34, true);
  if (p.author) {
    ctx.fillStyle = C.dim;
    fitText(ctx, `作成：${p.author}`, L, p.genre ? 218 : 184, headW, 26, 18, true);
  }

  // メイン3体・サブ3体
  const top = 252;
  const labelW = 46;
  const gap = 24;
  const gridX = L + labelW + 18;
  const cardW = (R - gridX - gap * 2) / 3;
  const cardH = 288;
  ["メイン", "サブ"].forEach((label, r) => {
    const yy = top + r * (cardH + gap);
    ctx.fillStyle = r === 0 ? C.main : C.sub;
    roundRect(ctx, L, yy, labelW, cardH, 14);
    ctx.fill();
    ctx.fillStyle = C.white;
    ctx.font = font(24, true);
    ctx.textAlign = "center";
    [...label].forEach((ch, i) => ctx.fillText(ch, L + labelW / 2, yy + cardH / 2 - ((label.length - 1) * 32) / 2 + i * 32 + 9));
    ctx.textAlign = "left";
    for (let c = 0; c < 3; c++) drawMember(ctx, p.members[r * 3 + c], gridX + c * (cardW + gap), yy, cardW, cardH);
  });

  // 得意・苦手
  const ny = top + cardH * 2 + gap + 28;
  const nh = IMAGE_H - ny - 52;
  // 初期位置を決めていれば左端に盤面を置き、得意・苦手をそのぶん細くする
  const posW = hasPositions(p.positions) ? 400 : 0;
  if (posW) drawPositions(ctx, p, L, ny, posW, nh);
  const nl = posW ? L + posW + 24 : L;
  const colW = (R - nl - 24) / 2;
  const notes: [string, string, string][] = [
    ["得意", p.strong, C.good],
    ["苦手", p.weak, C.bad],
  ];
  notes.forEach(([label, text, color], i) => {
    const nx = nl + i * (colW + 24);
    roundRect(ctx, nx, ny, colW, nh, 18);
    ctx.fillStyle = C.card;
    ctx.fill();
    ctx.strokeStyle = C.cardLine;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = color;
    roundRect(ctx, nx + 22, ny + 22, 8, nh - 44, 4);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.font = font(24, true);
    ctx.fillText(label, nx + 46, ny + 50);
    ctx.fillStyle = text ? C.white : C.faint;
    ctx.font = font(27, true);
    wrapText(ctx, text || "—", nx + 46, ny + 92, colW - 80, 36, Math.max(1, Math.floor((nh - 70) / 36)));
  });

  ctx.fillStyle = C.faint;
  ctx.font = font(16);
  ctx.textAlign = "right";
  ctx.fillText("妖怪ウォッチ3 パーティ編成・データベース（非公式）　データ：togenyan「妖怪関係」・攻略大百科", R, IMAGE_H - 20);
  ctx.textAlign = "left";
}

export function downloadCanvas(canvas: HTMLCanvasElement, name: string) {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${name.replace(/[\\/:*?"<>|]/g, "_") || "party"}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, "image/png");
}
