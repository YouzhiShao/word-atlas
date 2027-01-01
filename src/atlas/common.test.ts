import assert from "node:assert/strict";
import { test } from "node:test";
import { href, parse } from "../lib/router";
import { buildSession } from "../store/session";
import { emptyProgress, defaultSettings } from "../store/store";
import { attachCommon, filterCommon, type CommonFile } from "./common";
import type { Atlas, Entry, WordRef } from "./types";

const ref = (id: string, order: number): WordRef => ({
  id,
  word: id,
  zh: `n. 释义${order}`,
  ipa: "",
  cefr: 2,
  topic: 0,
  media: 0,
  order,
});
const words = ["apple", "bridge", "candle", "desk", "engine"].map(ref);
const entry = (id: string): Entry => ({
  id,
  w: id,
  uk: "",
  us: "",
  senses: [],
  ex: [],
  col: [],
  fam: [],
  syn: [],
  ant: [],
  tip: "",
  cefr: "B1",
  topic: "daily",
  m: 0,
});
const atlas: Atlas = {
  id: "t",
  name: "t",
  kind: "open",
  count: words.length,
  examples: 0,
  illustrated: 0,
  topics: [["daily", "生活"]],
  cefr: ["A1", "A2", "B1"],
  words,
  byId: new Map(words.map((w) => [w.id, w])),
  byWord: new Map(words.map((w) => [w.word, w])),
  entry: async (id) => entry(id),
  peek: () => undefined,
  img: () => null,
  audio: () => null,
};
const file: CommonFile = {
  lessons: [
    { id: "l1", name: "一", tag: "high" },
    { id: "l2", name: "二", tag: "low" },
  ],
  words: [
    {
      id: "apple",
      word: "apple",
      tags: ["high", "low"],
      lessons: ["l1", "l2"],
      tips: [{ type: "拆词", text: "测试技巧", lesson: "l1" }],
      related: [],
    },
    {
      id: "cw-zorb",
      word: "zorb",
      tags: ["low"],
      lessons: ["l2"],
      tips: [],
      related: [],
      entry: {
        uk: "/zɔːb/",
        us: "",
        senses: [{ pos: "n.", zh: "悠波球", en: "" }],
        ex: [],
      },
    },
    {
      id: "gone",
      word: "gone",
      tags: ["high"],
      lessons: ["l1"],
      tips: [],
      related: [],
    },
  ],
};

test("the channel leaves the atlas's own words, count and entries alone", async () => {
  const a = attachCommon(atlas, file);
  assert.equal(a.words, atlas.words);
  assert.equal(a.count, atlas.count);
  assert.equal(a.byId.get("apple"), atlas.byId.get("apple"));
  assert.equal(atlas.byId.has("cw-zorb"), false);
  assert.deepEqual(await a.entry("apple"), entry("apple"));
  assert.equal((await a.entry("cw-zorb")).senses[0].zh, "悠波球");
});

test("words without an atlas entry or their own entry are dropped", () => {
  assert.deepEqual(
    attachCommon(atlas, file).common!.words.map((w) => w.id),
    ["apple", "cw-zorb"],
  );
});

test("filters by tag, lesson, tips and text, best match first", () => {
  const a = attachCommon(atlas, file);
  const ids = (f: Parameters<typeof filterCommon>[1]) =>
    filterCommon(a, f).map((w) => w.id);
  assert.deepEqual(ids({}), ["apple", "cw-zorb"]);
  assert.deepEqual(ids({ tag: "high" }), ["apple"]);
  assert.deepEqual(ids({ tag: "low" }), ["apple", "cw-zorb"]);
  assert.deepEqual(ids({ lesson: "l1" }), ["apple"]);
  assert.deepEqual(ids({ tips: true }), ["apple"]);
  assert.deepEqual(ids({ q: "技巧" }), ["apple"]);
  assert.deepEqual(ids({ q: "悠波" }), ["cw-zorb"]);
  assert.deepEqual(filterCommon(atlas, {}), []);
});

test("extra words can be studied with full sets of options", () => {
  const a = attachCommon(atlas, file);
  const s = buildSession(a, emptyProgress("t"), defaultSettings, {
    ids: ["cw-zorb", "apple"],
  });
  assert.deepEqual([...s.newIds].sort(), ["apple", "cw-zorb"]);
  for (const step of s.steps)
    if (step.kind !== "intro" && step.options)
      assert.ok(step.options.length >= 4 && step.options.includes(step.id));
});

test("channel filters survive the URL round trip", () => {
  const h = href(
    { page: "common", tag: "high", lesson: "l1", tips: true, q: "a&b" },
    "apple",
  );
  assert.deepEqual(parse(h), {
    route: { page: "common", tag: "high", lesson: "l1", tips: true, q: "a&b" },
    word: "apple",
  });
  assert.equal(href({ page: "common" }), "#/common");
});

test("a picture is read next to the data file and only affects its own word", () => {
  const withArt: CommonFile = {
    ...file,
    words: file.words.map((w) =>
      w.entry ? { ...w, img: "common-art/zorb.svg" } : w,
    ),
  };
  const a = attachCommon(atlas, withArt, "/local/common.json");
  const zorb = a.byId.get("cw-zorb")!;
  assert.equal(a.img(zorb, "thumb"), "/local/common-art/zorb.svg");
  assert.equal(zorb.media & 1, 1);
  assert.equal(a.img(a.byId.get("apple")!), null);
  const plain = attachCommon(atlas, file, "/local/common.json");
  assert.equal(plain.img(plain.byId.get("cw-zorb")!), null);
});
