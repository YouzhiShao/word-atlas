import { useAtlas } from "../atlas/context";
import { openWord } from "../lib/router";

/** Teacher's memory tricks for a word; renders nothing outside the 常用词 channel data. */
export function TeacherTips({ id, links }: { id: string; links: boolean }) {
  const atlas = useAtlas();
  const item = atlas.common?.byId.get(id);
  if (!item || (!item.tips.length && !item.related.length)) return null;
  return (
    <section className="block teacher-tips">
      {item.tips.length > 0 && (
        <>
          <h3 className="eyebrow">老师的小技巧</h3>
          <ul>
            {item.tips.map((t) => (
              <li key={t.text}>
                <span className="tip-type">{t.type}</span>
                <p>
                  {t.text}
                  {t.note && <small>更正：{t.note}</small>}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
      {item.related.length > 0 && (
        <div className="together">
          <h3 className="eyebrow">放在一起记</h3>
          <p>
            {item.related.map((r) => {
              const to =
                atlas.common!.byWord.get(r.w.toLowerCase()) ??
                atlas.byWord.get(r.w.toLowerCase())?.id;
              const zh = r.zh || (to ? atlas.byId.get(to)?.zh : "");
              const body = (
                <>
                  <b lang="en">{r.w}</b>
                  {zh && <small>{zh}</small>}
                </>
              );
              return to && to !== id && links ? (
                <button type="button" key={r.w} onClick={() => openWord(to)}>
                  {body}
                </button>
              ) : (
                <span key={r.w}>{body}</span>
              );
            })}
          </p>
        </div>
      )}
    </section>
  );
}
