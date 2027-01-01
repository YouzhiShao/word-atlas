/**
 * Builds `.local/common.json`, the data behind the 常用词 channel.
 *
 *   node scripts/build-common.mjs <wordbank dir>
 *
 * Words found in the open atlas only reference its entry, so definitions,
 * pictures and audio stay the atlas's own. The rest carry a small entry here.
 * Teacher tips are third-party material: the output stays in the git-ignored
 * `.local/` folder and must not be committed without permission.
 */
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2];
if (!dir) {
  console.error("用法：node scripts/build-common.mjs <词库目录>");
  process.exit(1);
}
const root = path.resolve(import.meta.dirname, "..");
const index = JSON.parse(
  fs.readFileSync(path.join(root, "public/atlas/index.json"), "utf8"),
);

const clean = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const atlas = new Map();
for (const row of index.words)
  if (!atlas.has(clean(row[1]))) atlas.set(clean(row[1]), row[0]);

/** US/UK spellings of the same word; only ever used to find an existing atlas entry. */
function spellings(word) {
  const w = clean(word);
  const swaps = [
    [/or$/, "our"],
    [/our$/, "or"],
    [/ize$/, "ise"],
    [/ise$/, "ize"],
    [/yze$/, "yse"],
    [/yse$/, "yze"],
    [/ization$/, "isation"],
    [/isation$/, "ization"],
    [/(?<=...)er$/, "re"],
    [/(?<=...)re$/, "er"],
    [/og$/, "ogue"],
    [/ogue$/, "og"],
    [/ense$/, "ence"],
    [/ence$/, "ense"],
    [/orable$/, "ourable"],
    [/ourable$/, "orable"],
    [/orite$/, "ourite"],
    [/ourite$/, "orite"],
  ];
  return [
    w,
    ...swaps.filter(([re]) => re.test(w)).map(([re, to]) => w.replace(re, to)),
  ];
}
/** Prefixes and suffixes such as "-less" are not the word they look like. */
const isAffix = (word) => /^-|-$/.test(word.trim());
/** Model sentences and fill-in templates from the handouts do not belong in a word list. */
const isSentence = (word) => /[.!?]["”]?$|_|…|\.\.\./.test(word.trim());
const atlasId = (word) =>
  isAffix(word)
    ? undefined
    : spellings(word)
        .map((s) => atlas.get(s))
        .find(Boolean);

const TAG = { core: "high", basic: "basic", low: "low" };
const lessonKey = (id) => {
  const [, kind, ext, no] = id.match(/^(core|basic|low)(-ext)?(\d+)$/) ?? [];
  if (!kind) throw new Error(`不认识的课：${id}`);
  return {
    tag: TAG[kind],
    sort:
      ["core", "basic", "low"].indexOf(kind) * 1000 +
      (ext ? 500 : 0) +
      Number(no),
  };
};

// Keep notes that correct a fact; drop the ones about transcription or tone.
const CORRECTS =
  /真实词源|实际上|规范写法|严格说|正常写|口误|Great Depression|注意拼写|不可数|差一个字母|表示“弓”|两词同源|3\.785|雕塑家|还有幸福/;

const books = fs
  .readdirSync(dir)
  .filter((f) => /^(core|basic|low).*\.json$/.test(f))
  .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")))
  .map((b) => ({ ...b, ...lessonKey(b.book.id) }))
  .sort((a, b) => a.sort - b.sort);

const words = new Map();
const skipped = [];
for (const b of books)
  for (const x of b.units.flatMap((u) => u.words)) {
    if (isSentence(x.text)) {
      skipped.push(x.text);
      continue;
    }
    const text = x.text.replace(/[,，]$/, "");
    const atlasRef = atlasId(text);
    const key = atlasRef ?? (isAffix(text) ? text : clean(text));
    let w = words.get(key);
    if (!w)
      words.set(
        key,
        (w = {
          word: text,
          atlasRef,
          taught: [],
          listed: [],
          tips: [],
          related: new Map(),
          src: [],
        }),
      );
    w[x.source === "video" ? "taught" : "listed"].push(b);
    w.src.push(x);
    for (const m of x.mnemonics)
      if (!w.tips.some((t) => t.text === m.text))
        w.tips.push({
          type: m.type,
          text: m.text,
          lesson: b.book.id,
          ...(m.note && CORRECTS.test(m.note) ? { note: m.note } : {}),
        });
    for (const r of x.related)
      if (!w.related.has(clean(r.text)))
        w.related.set(clean(r.text), { w: r.text, zh: r.cn });
    for (const r of x.relatedTo ?? [])
      if (!w.related.has(clean(r))) w.related.set(clean(r), { w: r, zh: "" });
  }

const ids = new Set(index.words.map((r) => r[0]));
const out = [...words.values()].map((w) => {
  // A word belongs to the lists that teach it; handout-only words to those that list them.
  const from = w.taught.length ? w.taught : w.listed;
  const item = {
    id:
      w.atlasRef ??
      `cw-${isAffix(w.word) ? "affix-" : ""}${clean(w.word).replace(/ /g, "-")}`,
    word: w.word,
    tags: [...new Set(from.map((b) => b.tag))],
    lessons: [...new Set([...w.taught, ...w.listed].map((b) => b.book.id))],
    tips: w.tips,
    related: [...w.related.values()],
  };
  if (w.atlasRef) return item;
  if (ids.has(item.id)) throw new Error(`编号重复：${item.id}`);
  ids.add(item.id);
  const best = w.src.find((x) => x.phonetic) ?? w.src[0];
  const handout = w.src.find((x) => x.handout)?.handout;
  const ex = [];
  for (const x of w.src)
    for (const e of [x.example, ...(x.handout?.examples ?? [])])
      if (e?.en && !ex.some((y) => y.en === e.en))
        ex.push({ en: e.en, zh: e.cn ?? "" });
  // Pictures drawn for words the atlas lacks: .local/common-art/<id without "cw-">.svg
  const art = `common-art/${item.id.slice(3)}.svg`;
  if (fs.existsSync(path.join(root, ".local", art))) item.img = art;
  item.entry = {
    uk: best.phonetic ?? handout?.phonetic ?? "",
    us: best.phonetic ? "" : (handout?.phonetic ?? ""),
    senses: [{ pos: best.pos, zh: best.cn.join("；"), en: "" }],
    ex: ex.slice(0, 2),
  };
  return item;
});

const lessons = books.map((b) => ({
  id: b.book.id,
  name: b.book.name,
  tag: b.tag,
}));
fs.mkdirSync(path.join(root, ".local"), { recursive: true });
fs.writeFileSync(
  path.join(root, ".local/common.json"),
  JSON.stringify({ lessons, words: out }),
);
if (skipped.length)
  console.log(`跳过整句 ${skipped.length} 条：${skipped.join(" | ")}`);
const n = (f) => out.filter(f).length;
console.log(
  `${out.length} 词：原词库有 ${n((w) => !w.entry)}，另补 ${n((w) => w.entry)}（有插画 ${n((w) => w.img)}）；有小技巧 ${n((w) => w.tips.length)}，共 ${out.reduce((a, w) => a + w.tips.length, 0)} 条；` +
    `高频 ${n((w) => w.tags.includes("high"))}，基础 ${n((w) => w.tags.includes("basic"))}，低频 ${n((w) => w.tags.includes("low"))}`,
);
