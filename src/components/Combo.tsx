// 候補から選べて、自由に書くこともできる入力欄（妖怪・魂・技の選択に使う）
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { matches, rank } from "../lib/search";

export interface ComboOption {
  key: string;
  label: string;
  sub?: string;
  /** 検索に使う追加の文字（読み・通称・説明・タグ） */
  search?: string[];
}

interface Props {
  value: string;
  options: ComboOption[];
  placeholder?: string;
  /** 候補を選んだとき */
  onPick: (opt: ComboOption) => void;
  /** 自由入力を許すとき、確定した文字を渡す */
  onFree?: (text: string) => void;
  onClear?: () => void;
  /** 一度に並べる候補の数。下までスクロールすると、同じ数ずつ続きを出す */
  max?: number;
  ariaLabel: string;
}

export function Combo({ value, options, placeholder, onPick, onFree, onClear, max = 40, ariaLabel }: Props) {
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [limit, setLimit] = useState(max);
  const listId = useId();
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => setText(value), [value]);

  const hits = useMemo(() => {
    const q = text === value ? "" : text;
    const hit = options.filter((o) => matches(q, o.label, ...(o.search ?? [])));
    if (q) hit.sort((a, b) => rank(q, a.label, ...(a.search ?? []).slice(0, 2)) - rank(q, b.label, ...(b.search ?? []).slice(0, 2)));
    return hit;
  }, [text, value, options]);
  const shown = hits.slice(0, limit);
  const more = () => setLimit((n) => (n < hits.length ? n + max : n));

  useEffect(() => {
    setActive(0);
    setLimit(max);
  }, [text, max]);

  const commitFree = () => {
    if (onFree && text !== value) onFree(text.trim());
    else setText(value);
  };

  const pick = (o: ComboOption) => {
    onPick(o);
    setOpen(false);
  };

  return (
    <div
      className="combo"
      ref={wrap}
      onBlur={(e) => {
        if (!wrap.current?.contains(e.relatedTarget as Node)) {
          setOpen(false);
          commitFree();
        }
      }}
    >
      <div className="combo-input">
        <input
          value={text}
          placeholder={placeholder}
          aria-label={ariaLabel}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          onFocus={(e) => {
            setOpen(true);
            e.target.select();
          }}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            // 日本語入力の変換を確定する Enter では、候補を選ばない
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActive((a) => {
                if (a + 1 >= shown.length - 1) more();
                return Math.min(a + 1, hits.length - 1);
              });
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (open && shown[active] && text !== value) pick(shown[active]);
              else {
                commitFree();
                setOpen(false);
              }
            } else if (e.key === "Escape") {
              setText(value);
              setOpen(false);
            }
          }}
        />
        {value && onClear && (
          <button type="button" className="combo-clear" aria-label="消す" onClick={() => onClear()}>
            ×
          </button>
        )}
      </div>
      {open && shown.length > 0 && (
        <ul
          className="combo-list"
          id={listId}
          role="listbox"
          onScroll={(e) => {
            const el = e.currentTarget;
            // 下の端に近づいたら続きを出す
            if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) more();
          }}
        >
          {shown.map((o, i) => (
            <li key={o.key} role="option" aria-selected={i === active}>
              <button
                type="button"
                className={i === active ? "active" : ""}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(o)}
              >
                <span className="combo-label">{o.label}</span>
                {o.sub && <span className="combo-sub">{o.sub}</span>}
              </button>
            </li>
          ))}
          {shown.length < hits.length && (
            <li className="combo-more" aria-hidden="true">
              <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={more}>
                続きを表示（あと{hits.length - shown.length}件）
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
