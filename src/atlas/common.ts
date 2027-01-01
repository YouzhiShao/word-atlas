import { MEDIA, type Atlas, type Entry, type WordRef } from "./types";

/**
 * The 常用词 channel: three everyday word lists laid over the open atlas.
 * Words the atlas already has keep its entry untouched and only gain teacher
 * tips; the few it lacks bring a small entry of their own. The data is
 * third-party teaching material, so it is read from the git-ignored `.local/`
 * folder in development, or from an explicitly configured URL.
 */
export type CommonTag = "high" | "basic" | "low";

export const COMMON_TAGS: [CommonTag, string][] = [
  ["high", "高频词"],
  ["basic", "基础词"],
  ["low", "低频词"],
];
export const tagName = (t: CommonTag) => COMMON_TAGS.find(([k]) => k === t)![1];

export interface CommonTip {
  type: string;
  text: string;
  lesson: string;
  /** Correction to the original tip, added by the editor. */
  note?: string;
}

export interface CommonWord {
  id: string;
  word: string;
  tags: CommonTag[];
  lessons: string[];
  tips: CommonTip[];
  related: { w: string; zh: string }[];
  /** Present only when the open atlas has no such word. */
  entry?: Pick<Entry, "uk" | "us" | "senses" | "ex">;
  /** Picture for such a word, relative to the data file. */
  img?: string;
}

export interface CommonFile {
  lessons: { id: string; name: string; tag: CommonTag }[];
  words: CommonWord[];
}

export interface CommonChannel {
  lessons: CommonFile["lessons"];
  words: CommonWord[];
  byId: Map<string, CommonWord>;
  /** Lowercase word -> id, for linking related words inside the channel. */
  byWord: Map<string, string>;
}

export interface CommonFilter {
  tag?: string;
  lesson?: string;
  tips?: boolean;
  q?: string;
}

const SOURCE: string =
  import.meta.env?.VITE_COMMON_WORDS_URL ||
  (import.meta.env?.DEV ? "/local/common.json" : "");

/** Adds the channel to an atlas. Extra words become openable and learnable but stay out of `words`, so counts and the learning path do not change. */
export function attachCommon(
  atlas: Atlas,
  file: CommonFile,
  base = SOURCE,
): Atlas {
  const dir = base.slice(0, base.lastIndexOf("/") + 1);
  const art = new Map<string, string>();
  const byId = new Map(atlas.byId);
  const extra = new Map<string, Entry>();
  const level = Math.max(0, atlas.cefr.indexOf("B1"));
  const words = file.words.filter((w) => w.entry || atlas.byId.has(w.id));
  words.forEach((w, i) => {
    if (!w.entry || atlas.byId.has(w.id)) return;
    const media = w.img ? MEDIA.img : 0;
    if (w.img) art.set(w.id, dir + w.img);
    extra.set(w.id, {
      id: w.id,
      w: w.word,
      ...w.entry,
      col: [],
      fam: [],
      syn: [],
      ant: [],
      tip: "",
      cefr: "",
      topic: "",
      m: media,
    });
    const s = w.entry.senses[0];
    byId.set(w.id, {
      id: w.id,
      word: w.word,
      zh: `${s?.pos ?? ""} ${s?.zh ?? ""}`.trim(),
      ipa: w.entry.uk || w.entry.us,
      cefr: level,
      topic: i % Math.max(1, atlas.topics.length),
      media,
      // Only used to pick quiz distractors from nearby atlas words.
      order: Math.floor(
        (i / words.length) * Math.max(0, atlas.words.length - 1),
      ),
      extra: true,
    } satisfies WordRef);
  });
  return {
    ...atlas,
    byId,
    peek: (id) => extra.get(id) ?? atlas.peek(id),
    entry: async (id) => extra.get(id) ?? atlas.entry(id),
    img: (ref, size) => art.get(ref.id) ?? atlas.img(ref, size),
    common: {
      lessons: file.lessons,
      words,
      byId: new Map(words.map((w) => [w.id, w])),
      byWord: new Map(words.map((w) => [w.word.toLowerCase(), w.id])),
    },
  };
}

/** The atlas with the channel when its data is available, otherwise the atlas as is. */
export async function withCommon(atlas: Atlas): Promise<Atlas> {
  if (!SOURCE) return atlas;
  try {
    const res = await fetch(SOURCE, { cache: "no-cache" });
    if (!res.ok || !(res.headers.get("content-type") || "").includes("json"))
      return atlas;
    return attachCommon(atlas, (await res.json()) as CommonFile);
  } catch {
    return atlas;
  }
}

export function filterCommon(atlas: Atlas, f: CommonFilter): CommonWord[] {
  const c = atlas.common;
  if (!c) return [];
  const q = f.q?.trim().toLowerCase();
  const list = c.words.filter((w) => {
    if (f.tag && !w.tags.includes(f.tag as CommonTag)) return false;
    if (f.lesson && !w.lessons.includes(f.lesson)) return false;
    if (f.tips && !w.tips.length) return false;
    if (!q) return true;
    return (
      w.word.toLowerCase().includes(q) ||
      !!atlas.byId.get(w.id)?.zh.includes(q) ||
      w.tips.some((t) => t.text.toLowerCase().includes(q))
    );
  });
  if (!q) return list;
  const rank = (w: CommonWord) => {
    const t = w.word.toLowerCase();
    return t === q ? 0 : t.startsWith(q) ? 1 : t.includes(q) ? 2 : 3;
  };
  return list.sort((a, b) => rank(a) - rank(b));
}
