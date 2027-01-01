import { Lightbulb, Play, Search, X } from "lucide-react";
import { useDeferredValue, useMemo, useRef } from "react";
import {
  COMMON_TAGS,
  filterCommon,
  tagName,
  type CommonWord,
} from "../atlas/common";
import { useAtlas } from "../atlas/context";
import { morphFrom } from "../lib/motion";
import { go, openWord, type Route } from "../lib/router";
import { cue } from "../lib/sound";
import { useWidth, useWindowRange } from "../lib/virtual";
import { buildSession } from "../store/session";
import { isMastered } from "../store/srs";
import { store, useStore } from "../store/store";
import { Illustration } from "../ui/Illustration";
import { Speak } from "../ui/Speak";
import "../styles/common.css";

type CommonRoute = Extract<Route, { page: "common" }>;

export function CommonPage({ route }: { route: CommonRoute }) {
  const atlas = useAtlas();
  const progress = useStore((s) => s.progress);
  const settings = useStore((s) => s.settings);
  const q = useDeferredValue(route.q);
  const { tag, lesson, tips } = route;
  const list = useMemo(
    () => filterCommon(atlas, { tag, lesson, tips, q }),
    [atlas, tag, lesson, tips, q],
  );
  const counts = useMemo(() => {
    const words = atlas.common?.words ?? [];
    return Object.fromEntries(
      COMMON_TAGS.map(([t]) => [
        t,
        words.filter((w) => w.tags.includes(t)).length,
      ]),
    );
  }, [atlas]);
  const fresh = useMemo(() => {
    const known = new Set(progress.known ?? []);
    return list
      .filter((w) => !progress.cards[w.id] && !known.has(w.id))
      .slice(0, settings.dailyNew || 10);
  }, [list, progress.cards, progress.known, settings.dailyNew]);

  const common = atlas.common;
  if (!common)
    return (
      <div className="page">
        <div className="empty">
          <p>
            还没有常用词数据。用 scripts/build-common.mjs 在本地生成后再打开。
          </p>
        </div>
      </div>
    );

  const set = (patch: Partial<CommonRoute>) =>
    go({ ...route, ...patch }, null, true);
  const learn = () => {
    const session = buildSession(atlas, progress, settings, {
      ids: fresh.map((w) => w.id),
    });
    if (!session.steps.length) return;
    store.progress((p) => ({ ...p, session }));
    if (settings.sfx) void cue("start");
    go({ page: "learn" });
  };
  const lessons = common.lessons.filter((l) => !tag || l.tag === tag);

  return (
    <div className="page atlas common">
      <header className="atlas-head">
        <div>
          <p className="eyebrow">
            常用词 · {common.words.length.toLocaleString()} 词
          </p>
          <h1 className="display">
            常用的词，
            <br className="br-sm" />
            用巧劲记。
          </h1>
          <p className="lede">高频词、基础词、低频词，配上老师讲义里的小技巧</p>
        </div>
        <label className="search">
          <Search size={19} />
          <input
            value={route.q ?? ""}
            onChange={(e) => set({ q: e.target.value || undefined })}
            placeholder="搜索单词、释义或小技巧"
            spellCheck={false}
            autoComplete="off"
          />
          {route.q && (
            <button
              className="icon-btn"
              onClick={() => set({ q: undefined })}
              aria-label="清空搜索"
            >
              <X size={16} />
            </button>
          )}
        </label>
      </header>

      <div className="filters">
        <div className="chips" role="group" aria-label="词频">
          <button
            className={`chip-btn ${!tag ? "is-on" : ""}`}
            aria-pressed={!tag}
            onClick={() => set({ tag: undefined, lesson: undefined })}
          >
            全部
          </button>
          {COMMON_TAGS.map(([t, name]) => (
            <button
              key={t}
              className={`chip-btn freq freq-${t} ${tag === t ? "is-on" : ""}`}
              aria-pressed={tag === t}
              onClick={() =>
                set({ tag: tag === t ? undefined : t, lesson: undefined })
              }
            >
              {name} {counts[t].toLocaleString()}
            </button>
          ))}
        </div>
        <div className="filters-row">
          <select
            className="chip-btn lesson-pick"
            value={lesson ?? ""}
            onChange={(e) => set({ lesson: e.target.value || undefined })}
            aria-label="按课筛选"
          >
            <option value="">所有课</option>
            {lessons.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <button
            className={`chip-btn tips-only ${tips ? "is-on" : ""}`}
            aria-pressed={!!tips}
            onClick={() => set({ tips: tips ? undefined : true })}
          >
            <Lightbulb size={15} /> 只看有小技巧的
          </button>
          <span className="result-count">
            {list.length.toLocaleString()} 个结果
          </span>
          <button
            className="btn btn-primary common-learn"
            onClick={learn}
            disabled={!fresh.length}
          >
            <Play size={15} />{" "}
            {fresh.length
              ? `背这里的 ${fresh.length} 个新词`
              : "这里没有新词了"}
          </button>
        </div>
      </div>

      {list.length ? (
        <CommonGrid items={list} />
      ) : (
        <div className="empty">
          <img src={`${import.meta.env.BASE_URL}brand/empty.webp`} alt="" />
          <p>没有找到词。换个筛选条件试试。</p>
        </div>
      )}
    </div>
  );
}

const ROW = 148;
const GAP = 12;

function CommonGrid({ items }: { items: CommonWord[] }) {
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  const cards = useStore((s) => s.progress.cards);
  const known = useStore((s) => s.progress.known);
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const cols = Math.max(1, Math.floor((width + GAP) / (400 + GAP)));
  const cell = (width - GAP * (cols - 1)) / cols;
  const rows = Math.ceil(items.length / cols);
  const [a, b] = useWindowRange(box, ROW + GAP, rows);
  return (
    <div ref={box} className="vgrid" style={{ height: rows * (ROW + GAP) }}>
      {width > 0 &&
        items.slice(a * cols, b * cols).map((w, i) => {
          const n = a * cols + i;
          const ref = atlas.byId.get(w.id)!;
          const state =
            known?.includes(w.id) || isMastered(cards[w.id])
              ? "is-mastered"
              : cards[w.id]
                ? "is-learning"
                : "";
          const tip = w.tips[0];
          return (
            <div
              key={w.id}
              className="common-card"
              style={{
                transform: `translate(${(n % cols) * (cell + GAP)}px, ${Math.floor(n / cols) * (ROW + GAP)}px)`,
                width: cell,
                height: ROW,
              }}
            >
              <button
                type="button"
                className="common-open"
                aria-label={`打开 ${w.word} 词卡`}
                onClick={(e) =>
                  morphFrom(
                    e.currentTarget.parentElement!.querySelector<HTMLElement>(
                      ".illo",
                    ),
                    () => openWord(w.id),
                  )
                }
              />
              <Illustration
                src={atlas.img(ref, "thumb")}
                word={w.word}
                topic={ref.topic}
              />
              <div className="common-text">
                <div className="common-top">
                  <span className="common-word" lang="en">
                    {w.word}
                  </span>
                  <span className={`row-dot ${state}`} />
                  <Speak
                    url={atlas.audio(ref, accent)}
                    text={w.word}
                    accent={accent}
                    size="sm"
                  />
                </div>
                <p className="common-zh">{ref.zh}</p>
                <p className="common-tags">
                  {w.tags.map((t) => (
                    <span key={t} className={`freq freq-${t}`}>
                      {tagName(t)}
                    </span>
                  ))}
                </p>
                {tip ? (
                  <p className="common-tip">
                    <b>{tip.type}</b> {tip.text}
                  </p>
                ) : w.related.length > 0 ? (
                  <p className="common-tip is-quiet">
                    和{" "}
                    {w.related
                      .slice(0, 3)
                      .map((r) => r.w)
                      .join("、")}{" "}
                    一起记
                  </p>
                ) : null}
              </div>
            </div>
          );
        })}
    </div>
  );
}
