export interface Yokai {
  id: number;
  name: string;
  kana: string;
  bsA: number[];
  bsB: number[];
  attack: string;
  technique: string;
  inspirit: string;
  soultimate: string;
  skill: string;
  /** 同じ名前の妖怪（ＵＳＡピョン）を見分けるための形態名 */
  variant?: string;
  // ここから下は攻略大百科から（ゲームの事実だけ）
  /** もとのランク（E・D・C・B・A・S） */
  rank?: string;
  /** 種族（イサマシ・フシギ…） */
  tribe?: string;
  /** そうびを持てる数 */
  equipSlots?: number;
  /** 移動待機時間（攻略大百科の「待機時間」。魂・スキルなどで短くなる前の、もとの値） */
  wait?: number;
  /** とくい・ニガテの属性 */
  strong?: string[];
  weak?: string[];
  /** 技の威力 */
  moves?: Partial<Record<"attack" | "technique" | "soultimate", MovePower>>;
  /** 必殺技の範囲（GAME-e から）。3×3 の9文字で、上の段（後ろ）から順に、当たるマスが "1" */
  range?: string;
}

export interface MovePower {
  power: number;
  /** 回数（必殺技・れんぞく攻撃） */
  hits?: number;
  /** 属性（ようじゅつ） */
  element?: string;
  /** 技レベル10のときの威力（GAME-e か、教わった値。回数は Lv1 と同じ） */
  power10?: number;
  /** power10 が、似たひっさつ（Lv1 の威力・回数・種類が同じ）から寄せた推定の値のとき true */
  power10Guess?: boolean;
}

/** マイニャンの能力の型（ニャン輩から教わる） */
export interface NyanPai {
  name: string;
  /** ちから・ようりょく・まもり・すばやさ の上がり下がり */
  profile: number[];
  teaches: string[];
}

export interface Soul {
  name: string;
  desc: string;
  tags?: string[];
}

export interface Equipment {
  name: string;
  desc: string;
  /** ちから・ようりょく・まもり・すばやさ */
  bonus: number[];
}

/** マイニャン（マッサラニャン）のカスタム */
export interface MyNyanCustom {
  /** 種族 */
  tribe: string;
  /** 能力の型（教わったニャン輩の名前） */
  style: string;
  skill: string;
  technique: string;
  soultimate: string;
  /** ステータス画面の数値（計算では出せないので、そのまま入れる）。未入力なら null */
  stats: number[] | null;
}

export interface Member {
  yokaiId: number | null;
  level: number;
  /** アゲランクの秘宝を使った回数（0〜5） */
  ageRank: number;
  /** 個体値（HP,ちから,ようりょく,まもり,すばやさ）。未入力なら null */
  iv: number[] | null;
  /** スポーツクラブの段階（ちから,ようりょく,まもり,すばやさ）。合計5段階まで */
  club: number[];
  /** そうび（魂・そうび）。妖怪によって1つか2つ */
  equips: string[];
  custom?: MyNyanCustom;
  note: string;
}

export interface Party {
  id: string;
  name: string;
  genre: string;
  author: string;
  /** 6体。0〜2がメイン、3〜5がサブ */
  members: Member[];
  /** メイン3体の初期位置（3×3 の盤面の 1〜9）。決めていなければ null */
  positions: (number | null)[];
  strong: string;
  weak: string;
  memo: string;
  createdAt: number;
  updatedAt: number;
}
