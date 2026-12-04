import { useEffect, useState } from "react";
import { LuX, LuSearch, LuCheck, LuPlus } from "react-icons/lu";
import api from "../../lib/api.js";
import { samePick } from "../../lib/shoeLines.js";

// Profile → "New arrivals in my size", when it's on: Everything, or Only
// what I pick. The shoe lines come from what this store carries
// (/users/size-picks/suggest): its top lines (tap one, then narrow to a
// model like Kobe 6 if they want), "More at this store" (lines found in
// its own names), and a search that also finds shoes and takes typos.
//   picks: null (everything) or a list; onChange(picks)
//   sizes: the shopper's sizes, for the summary line
// A catalog search: shoppers pick lines and shoes; no stock counts or
// "in your size" hints (stock and past sales only help search and order)

function Chip({ on, onClick, children, small = false }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border transition-colors ${small ? "px-2.5 py-0.5 text-[11px]" : "px-3 py-1 text-xs"} ${
        on ? "border-primary bg-primary text-primary-text" : "border-border text-text-muted hover:text-text"
      }`}
    >
      {children}
    </button>
  );
}

export default function SizeAlertPicks({ picks, onChange, sizes }) {
  const [lines, setLines] = useState([]);
  const [more, setMore] = useState([]);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState(null);
  // The Shoes search inside the results ("1 chicago" under Jordan)
  const [shoeQuery, setShoeQuery] = useState("");
  const [shoeFound, setShoeFound] = useState(null);
  const [error, setError] = useState("");
  // "+ Custom" in a family: the family being typed into, and the text
  const [customFor, setCustomFor] = useState(null);
  const [customText, setCustomText] = useState("");
  const [customError, setCustomError] = useState("");

  const onlyPicks = Array.isArray(picks);
  const list = picks || [];

  useEffect(() => {
    api
      .get("/users/size-picks/suggest")
      .then((res) => {
        setLines(res.data.data?.lines || []);
        setMore(res.data.data?.more || []);
      })
      .catch(() => {});
  }, []);

  // Search: after a short pause in typing
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      api
        .get(`/users/size-picks/suggest?q=${encodeURIComponent(q.slice(0, 40))}`)
        .then((res) => active && setFound({ ...res.data.data, q }))
        .catch(() => active && setFound({ families: [], lines: [], shoes: [], typed: null, failed: true, q }));
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  // Shoes search: the main search plus these words, up to 12 shoes
  const shoeBase = (found?.families?.[0]?.name || found?.corrected_to || query).trim();
  useEffect(() => {
    const extra = shoeQuery.trim();
    if (!extra) return undefined;
    const q = `${shoeBase} ${extra}`.slice(0, 40);
    let active = true;
    const timer = setTimeout(() => {
      api
        .get(`/users/size-picks/suggest?shoes=1&q=${encodeURIComponent(q)}`)
        .then((res) => active && setShoeFound({ shoes: res.data.data?.shoes || [], extra }))
        .catch(() => active && setShoeFound({ shoes: [], extra, failed: true }));
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [shoeQuery, shoeBase]);

  const searching = query.trim().length >= 2;
  const results = searching ? found : null;
  // Results for an older search, while the new one loads, show faded
  const stale = !!results && results.q !== query.trim();
  const has = (name) => list.some((p) => samePick(p, name));

  // A line and its models: picking the line covers them all
  const modelsOf = (line) => line.models || [];
  const lineOn = (line) => has(line.name) || modelsOf(line).some((m) => has(m.name));
  const without = (names) => list.filter((p) => !names.some((n) => samePick(p, n)));
  const toggleLine = (line) => {
    const family = [line.name, ...modelsOf(line).map((m) => m.name)];
    onChange(lineOn(line) ? without(family) : [...without(family), line.name]);
  };
  const pickModel = (line, model) => {
    const rest = without([line.name]);
    onChange(has(model.name) ? rest.filter((p) => !samePick(p, model.name)) : [...rest, model.name]);
  };
  const pickAllOf = (line) => onChange([...without([line.name, ...modelsOf(line).map((m) => m.name)]), line.name]);
  const toggle = (name) => onChange(has(name) ? without([name]) : [...list, name]);

  // A family's models or lines in A–Z order (numbers in order: 2 before 11)
  const az = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
  // What a custom pick in this family is called: "1 Low" under Jordan is
  // "Jordan 1 Low"; under a brand it's what they typed ("Pegasus")
  const customName = (f, text) => {
    const t = text.replace(/\s+/g, " ").trim();
    return f.brand || t.toLowerCase().startsWith(f.name.toLowerCase()) ? t : `${f.name} ${t}`;
  };
  const addCustom = (f) => {
    const t = customText.replace(/\s+/g, " ").trim();
    if (t.length < 2) {
      setCustomError("Type at least 2 letters");
      return;
    }
    const name = customName(f, t);
    if (name.length > 40 || !/^[\p{L}\p{N} '&.-]+$/u.test(name)) {
      setCustomError("Use letters and numbers, like 1 Low");
      return;
    }
    if (has(name)) {
      setCustomError("That's already one of your picks");
      return;
    }
    if (has(f.name)) {
      setCustomError(`All ${f.name} already covers it`);
      return;
    }
    onChange([...list, name]);
    setCustomFor(null);
    setCustomText("");
    setCustomError("");
  };
  // Everything picked in a family: All Jordan, its models, its customs
  const familyPicks = (f) => [f.name, ...modelsOf(f).map((m) => m.name), ...customsOf(f)].filter((n) => has(n));
  const clearFamily = (f) => onChange(without(familyPicks(f)));
  // Custom picks shown in a family ("Jordan 1 Low" under Jordan)
  const customsOf = (f) =>
    f.brand ? [] : list.filter((p) => p.toLowerCase().startsWith(`${f.name.toLowerCase()} `) && !modelsOf(f).some((m) => samePick(m.name, p)));

  // In search: a picked line (tap again to drop it), or a model its
  // picked line already covers ("Kobe 5" under Kobe, "Jordan 15" under
  // Jordan even when no store has had one)
  const families = results?.families || [];
  const parentOf = (name) =>
    [...families, ...lines].find((l) => modelsOf(l).some((m) => samePick(m.name, name)))?.name ||
    list.find((p) => {
      const rest = name.toLowerCase().startsWith(`${p.toLowerCase()} `) ? name.slice(p.length + 1) : "";
      return /^\d+$/.test(rest);
    }) ||
    null;
  const coveredBy = (name) => {
    const parent = parentOf(name);
    return parent && has(parent) ? parent : null;
  };
  const rowState = (name) => (!name ? null : has(name) ? "picked" : coveredBy(name) ? "covered" : null);
  const rowClass = (state) =>
    `flex w-full items-center justify-between gap-3 border-b border-border px-2 py-2.5 text-left text-sm transition-colors last:border-b-0 ${
      state === "picked" ? "bg-live/10 text-live font-medium hover:bg-live/15" : "hover:bg-surface-muted"
    }`;
  const rowCheck = (state) =>
    state && <LuCheck size={14} className={`mt-0.5 shrink-0 ${state === "picked" ? "text-live" : "text-text-muted"}`} aria-hidden="true" />;
  const choose = (name) => (has(name) ? toggle(name) : add(name));
  // A single shoe as a pick: its name without notes in brackets or marks
  // a pick can't hold ("Kobe 5 Protro Big Stage/Parade (2020)" →
  // "Kobe 5 Protro Big Stage Parade"). Women's and kids' versions keep
  // their tag, so they stay their own pick ("… Olive Women's", "… GS").
  const shoePick = (name) =>
    String(name)
      .replace(/\(([^)]*)\)/g, (m, note) => (/^(women'?s|wmns|gs|ps|td|kids)$/i.test(note.trim()) ? ` ${note} ` : " "))
      .replace(/[^\p{L}\p{N} '&.-]/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);

  // From search: add it (a model under a picked line stays covered)
  const add = (name) => {
    if (!name) return;
    if (has(name)) {
      setError("That's already one of your picks");
      return;
    }
    if (coveredBy(name)) {
      setError(`Already covered by ${coveredBy(name)}`);
      return;
    }
    // The results stay open, the pick now highlighted
    onChange([...list, name]);
    setError("");
  };

  // Picks that aren't a chip here (from search, or the pop-out)
  const shown = new Set(
    [...lines.flatMap((l) => [l.name, ...modelsOf(l).map((m) => m.name)]), ...more.map((m) => m.name)].map((n) => n.toLowerCase()),
  );
  const own = list.filter((p) => !shown.has(p.toLowerCase()));
  const openLines = lines.filter((l) => modelsOf(l).length > 0 && lineOn(l));
  // Shoe sizes only (they have a number: 10M/11.5W, 5Y); clothing sizes
  // like XL aren't about shoe lines
  const shoeSizes = sizes.filter((s) => /\d/.test(String(s)));
  const sizeText = shoeSizes.length ? shoeSizes.join(", ") : "your sizes";

  return (
    <div className="pb-2">
      <div className="mb-3 flex gap-1 rounded-lg bg-surface-muted p-1" role="radiogroup" aria-label="Which new arrivals">
        {[
          ["Everything", false],
          ["Only what I pick", true],
        ].map(([label, value]) => (
          <button
            key={label}
            type="button"
            role="radio"
            aria-checked={onlyPicks === value}
            onClick={() => onChange(value ? list : null)}
            className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              onlyPicks === value ? "bg-bg text-text shadow-sm" : "text-text-muted hover:text-text"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {!onlyPicks ? (
        <p className="text-xs text-text-muted">Every new pair in {sizes.length ? sizes.join(", ") : "your sizes"}.</p>
      ) : (
        <>
          <div className="relative">
            <LuSearch size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-text-muted" aria-hidden="true" />
            <input
              value={query}
              maxLength={40}
              onChange={(e) => {
                setQuery(e.target.value);
                setShoeQuery("");
                setError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (results) add(results.families?.[0]?.name || results.lines[0]?.name || results.typed?.name);
                } else if (e.key === "Escape") setQuery("");
              }}
              placeholder="Search what this store carries"
              aria-label="Search shoe lines"
              className="w-full rounded-lg border border-border bg-bg py-2 pr-8 pl-8 text-sm outline-none focus:border-text-muted"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center text-text-muted hover:text-text">
                <LuX size={16} aria-hidden="true" />
              </button>
            )}
          </div>
          {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}

          {searching ? (
            <div className={`mt-2 rounded-xl border border-border p-1.5 transition-opacity ${stale ? "opacity-50" : ""}`} aria-busy={stale}>
              {!results ? (
                <p className="px-2 py-2 text-xs text-text-muted">Searching…</p>
              ) : (
                <>
                  {/* A typo, searched as the store spells it: "orden" →
                      Jordan, "jordan 111" → Jordan 11 */}
                  {results.corrected_to && (
                    <div className="border-b border-border px-2 py-2.5 text-sm text-text-muted">
                      <p>
                        Showing results for <span className="font-semibold text-live">{results.corrected_to}</span>
                      </p>
                      {/* The other models it could be ("jordan 111": Jordan 1) */}
                      {results.corrected_others?.length > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <span className="text-xs">Or did you mean</span>
                          {results.corrected_others.map((o) => (
                            <button
                              key={o}
                              type="button"
                              onClick={() => setQuery(o)}
                              className="rounded-full border border-border px-2.5 py-0.5 text-xs text-text hover:border-text-muted"
                            >
                              {o}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {/* The keyword itself, first: any shoe with this name */}
                  {results.typed &&
                    (() => {
                      const state = rowState(results.typed.name);
                      return (
                        <button type="button" aria-pressed={state === "picked"} onClick={() => choose(results.typed.name)} className={rowClass(state)}>
                          <span className="flex min-w-0 items-start gap-1.5 break-words">
                            {rowCheck(state)}
                            {state === "picked" ? results.typed.name : `Add “${results.typed.name}”`}
                          </span>
                          <span className={`shrink-0 text-xs ${state === "picked" ? "" : "text-text-muted"}`}>
                            {state === "picked" ? "Picked" : "Any shoe with this name"}
                          </span>
                        </button>
                      );
                    })()}
                  {/* A whole family: All Jordan then every model, or All
                      Nike then its lines, all pickable */}
                  {families.map((f) => {
                    const state = rowState(f.name);
                    return (
                      <div key={f.name} className="mb-1.5 border-b border-border pb-2">
                        <button type="button" aria-pressed={state === "picked"} onClick={() => (state === "picked" ? toggle(f.name) : pickAllOf(f))} className={rowClass(state)}>
                          <span className="flex min-w-0 items-start gap-1.5 break-words">
                            {rowCheck(state)}All {f.name}
                          </span>
                        </button>
                        <div className="flex items-start justify-between gap-3 px-2 pt-1.5 pb-1">
                          <p className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-text-muted">
                            Or just these {f.brand ? "lines" : "models"}
                          </p>
                          {familyPicks(f).length > 0 && (
                            <button
                              type="button"
                              onClick={() => clearFamily(f)}
                              className="shrink-0 rounded-full border border-border px-2.5 py-0.5 text-[11px] font-medium text-text hover:border-text-muted"
                            >
                              {familyPicks(f).length > 1 ? `Clear all ${familyPicks(f).length}` : "Clear"}
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5 px-2">
                          {[...modelsOf(f)].sort(az).map((m) => {
                            const picked = has(m.name);
                            const covered = !picked && has(f.name);
                            const short = m.name.startsWith(`${f.name} `) ? m.name.slice(f.name.length + 1) : m.name;
                            return (
                              <button
                                key={m.name}
                                type="button"
                                aria-pressed={picked}
                                aria-label={m.name}
                                onClick={() => pickModel(f, m)}
                                className={`inline-flex min-w-9 items-center justify-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                                  picked
                                    ? "border-primary bg-primary text-primary-text"
                                    : covered
                                      ? "border-live/30 bg-live/10 text-live"
                                      : "border-border text-text hover:border-text-muted"
                                }`}
                              >
                                {short}
                              </button>
                            );
                          })}
                          {customsOf(f).map((p) => (
                            <span key={p} className="inline-flex items-center gap-1 rounded-full border border-primary bg-primary py-1 pr-1.5 pl-2.5 text-xs text-primary-text">
                              {p.slice(f.name.length + 1)}
                              <button type="button" onClick={() => toggle(p)} aria-label={`Remove ${p}`} className="rounded-full p-0.5 hover:opacity-70">
                                <LuX size={11} aria-hidden="true" />
                              </button>
                            </span>
                          ))}
                          {customFor !== f.name && (
                            <button
                              type="button"
                              onClick={() => {
                                setCustomFor(f.name);
                                setCustomText("");
                                setCustomError("");
                              }}
                              className="inline-flex items-center gap-1 rounded-full border border-dashed border-text/30 px-2.5 py-1 text-xs text-text-muted hover:text-text"
                            >
                              <LuPlus size={12} aria-hidden="true" /> Custom
                            </button>
                          )}
                        </div>
                        {customFor === f.name && (
                          <div className="mt-2 px-2">
                            <div className="flex gap-2">
                              <input
                                autoFocus
                                value={customText}
                                maxLength={40}
                                onChange={(e) => {
                                  setCustomText(e.target.value);
                                  setCustomError("");
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    addCustom(f);
                                  } else if (e.key === "Escape") setCustomFor(null);
                                }}
                                placeholder="Type the shoe you want"
                                aria-label={`Custom ${f.name} pick`}
                                className="min-w-0 flex-1 rounded-lg border border-border bg-bg px-2.5 py-1.5 text-sm outline-none focus:border-text-muted"
                              />
                              <button
                                type="button"
                                onClick={() => addCustom(f)}
                                className="shrink-0 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-text"
                              >
                                Add
                              </button>
                              <button type="button" onClick={() => setCustomFor(null)} aria-label="Cancel" className="shrink-0 text-text-muted hover:text-text">
                                <LuX size={16} aria-hidden="true" />
                              </button>
                            </div>
                            {customText.trim().length >= 2 && !customError && (
                              <p className="mt-1 text-[11px] text-text-muted">Adds “{customName(f, customText)}”. We'll watch for it.</p>
                            )}
                            {customError && <p className="mt-1 text-[11px] text-danger">{customError}</p>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {results.lines.length > 0 && <p className="px-2 pt-1 text-[11px] text-text-muted">Lines</p>}
                  {results.lines.map((l) => {
                    const state = rowState(l.name);
                    return (
                      <button key={l.name} type="button" aria-pressed={state === "picked"} onClick={() => choose(l.name)} className={rowClass(state)}>
                        <span className="flex min-w-0 items-start gap-1.5 break-words">
                          {rowCheck(state)}
                          {l.name}
                        </span>
                        <span className={`shrink-0 text-xs ${state === "picked" ? "" : "text-text-muted"}`}>
                          {state === "covered" ? `Covered by ${coveredBy(l.name)}` : state === "picked" ? "Picked" : ""}
                        </span>
                      </button>
                    );
                  })}
                  {(results.shoes.length > 0 || shoeQuery) && (
                    <div className="px-2 pt-2">
                      <p className="text-[11px] text-text-muted">Shoes</p>
                      <div className="relative mt-1.5 mb-1">
                        <LuSearch size={13} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-text-muted" aria-hidden="true" />
                        <input
                          value={shoeQuery}
                          maxLength={30}
                          onChange={(e) => setShoeQuery(e.target.value)}
                          placeholder={`Find a specific ${shoeBase || "shoe"}`}
                          aria-label="Find a specific shoe"
                          className="w-full rounded-lg border border-border bg-bg py-1.5 pr-8 pl-8 text-xs outline-none focus:border-text-muted"
                        />
                        {shoeQuery && (
                          <button
                            type="button"
                            onClick={() => setShoeQuery("")}
                            aria-label="Clear shoe search"
                            className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center text-text-muted hover:text-text"
                          >
                            <LuX size={14} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  {shoeQuery.trim() && shoeFound?.extra === shoeQuery.trim() && !shoeFound.shoes.length && (
                    <p className="px-2 py-2 text-xs text-text-muted">
                      {shoeFound.failed ? "Search isn't working right now. Try again." : `No ${shoeBase} like that. Try other words, or + Custom above.`}
                    </p>
                  )}
                  {/* One row per shoe as it would be picked ("… Lost and Found
                      (GS)" and "(2022)" are the same pick) */}
                  {(shoeQuery.trim() ? shoeFound?.shoes || [] : results.shoes)
                    .filter((s, i, all) => all.findIndex((o) => samePick(shoePick(o.name), shoePick(s.name))) === i)
                    .map((s) => {
                    // Tap the shoe: just that shoe. "All Jordan 1": its line.
                    const pick = shoePick(s.name);
                    const lineState = s.line ? rowState(s.line) : null;
                    const state = has(pick) ? "picked" : lineState ? "covered" : null;
                    return (
                      <div key={s.name} className={rowClass(state)}>
                        <button
                          type="button"
                          aria-pressed={state === "picked"}
                          onClick={() => (state === "covered" ? setError(`All ${s.line} already covers it`) : choose(pick))}
                          className="flex min-w-0 flex-1 items-start gap-1.5 text-left"
                        >
                          {rowCheck(state)}
                          <span className="min-w-0 break-words">{s.name}</span>
                        </button>
                        {s.line && (
                          <button
                            type="button"
                            aria-pressed={lineState === "picked"}
                            onClick={() => (lineState === "covered" ? setError(`Already covered by ${coveredBy(s.line)}`) : choose(s.line))}
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-normal transition-colors ${
                              lineState ? "border-live/40 text-live" : "border-border text-text-muted hover:text-text"
                            }`}
                          >
                            {lineState ? "✓ " : ""}All {s.line}
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {results.failed ? (
                    <p className="px-2 py-2 text-xs text-danger">Search isn't working right now. Try again in a moment.</p>
                  ) : (
                    !families.length &&
                    !results.lines.length &&
                    !results.shoes.length &&
                    !results.typed && <p className="px-2 py-2 text-xs text-text-muted">Nothing like that. Use letters and numbers, like Sabrina 2.</p>
                  )}
                </>
              )}
            </div>
          ) : (
            <>
              {lines.length > 0 && <p className="mt-3 mb-1.5 text-[11px] text-text-muted">Popular lines</p>}
              <div className="flex flex-wrap gap-2">
                {lines.map((l) => (
                  <Chip key={l.name} on={lineOn(l)} onClick={() => toggleLine(l)}>
                    {l.name}
                  </Chip>
                ))}
                {own.map((p) => (
                  <span key={p} className="inline-flex items-center gap-1 rounded-full border border-primary bg-primary py-1 pr-1.5 pl-3 text-xs text-primary-text">
                    {p}
                    <button type="button" onClick={() => toggle(p)} aria-label={`Remove ${p}`} className="rounded-full p-0.5 hover:opacity-70">
                      <LuX size={12} aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>

              {/* Narrow a picked line to its models */}
              {openLines.map((l) => (
                <div key={l.name} className="mt-2.5 rounded-xl bg-surface-muted p-2">
                  <p className="mb-1.5 text-[11px] text-text-muted">{l.name}: every model, or just some</p>
                  <div className="flex flex-wrap gap-1.5">
                    <Chip small on={has(l.name)} onClick={() => pickAllOf(l)}>
                      All {l.name}
                    </Chip>
                    {modelsOf(l).map((m) => (
                      <Chip small key={m.name} on={has(m.name)} onClick={() => pickModel(l, m)}>
                        {m.name}
                      </Chip>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        // A blank slate: drop "All Jordan" so they choose
                        // the models they want (picked models stay)
                        if (has(l.name)) onChange(without([l.name]));
                        setQuery(l.name);
                      }}
                      className="rounded-full border border-dashed border-border px-2.5 py-0.5 text-[11px] text-text-muted hover:text-text"
                    >
                      More models…
                    </button>
                  </div>
                </div>
              ))}

              {more.length > 0 && (
                <>
                  <p className="mt-3 mb-1.5 text-[11px] text-text-muted">More at this store</p>
                  <div className="flex flex-wrap gap-2">
                    {more.map((m) => (
                      <Chip key={m.name} on={has(m.name)} onClick={() => toggle(m.name)}>
                        {m.name}
                      </Chip>
                    ))}
                  </div>
                </>
              )}
            </>
          )}

          <p className={`mt-3 text-xs ${list.length ? "text-text-muted" : "text-danger"}`}>
            {list.length ? `Only ${list.join(", ")} in ${sizeText}.` : "Pick at least one shoe line, or choose Everything."}
          </p>
        </>
      )}
    </div>
  );
}
