"use client";

import { useMemo, useState, type FormEvent } from "react";
import { ghosts as snapshot, traits } from "@/data/v2-rarity.json";
import { gen2Contract } from "@/lib/config";

// The artwork stays in snapshot order even when OpenSea updates its rankings.
const byId = new Map(snapshot.map(ghost => [ghost.id, ghost]));
const rowSize = 5;
function portrait(id: number) {
  const index = byId.get(id)!.rank - 1;
  const row = Math.floor(index / rowSize);
  return {
    backgroundImage: `url(/v2-rarity/${Math.floor(row / 2)}.webp)`,
    backgroundSize: "500% 200%",
    backgroundPosition: `${(index % rowSize) * 25}% ${(row % 2) * 100}%`,
  };
}

export function V2Rarity({ order }: { order: number[] | null }) {
  const ghosts = useMemo(() => order
    ? order.map((id, position) => ({ ...byId.get(id)!, rank: position + 1 }))
    : snapshot, [order]);
  const [index, setIndex] = useState(0);
  const [query, setQuery] = useState("");
  const [invalid, setInvalid] = useState(false);
  const ghost = ghosts[index];
  const first = index - index % rowSize;
  const selectedTraits = ghost.traits.map(id => traits[id]);

  function select(position: number) {
    setIndex(position);
    setInvalid(false);
    setQuery("");
  }

  function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const number = query.trim().replace(/^#/, "");
    const position = ghosts.findIndex(item => item.id === Number(number));
    if (!/^\d+$/.test(number) || position < 0) {
      setInvalid(true);
      return;
    }
    select(position);
  }

  return (
    <section className="panel mt-12 p-5 sm:p-8" aria-labelledby="rarity-title">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="rarity-title" className="font-display text-3xl sm:text-4xl">V2 rarity tracker</h2>
        <form onSubmit={lookup} className="w-full sm:w-auto">
          <div className="flex gap-2">
            <input aria-label="Ghost number" inputMode="numeric" value={query} aria-invalid={invalid}
              placeholder={`Ghost #1–${ghosts.length}`}
              className="min-w-0 flex-1 rounded-full border border-hairline bg-void px-4 text-base sm:w-48"
              onChange={event => { setQuery(event.target.value); setInvalid(false); }} />
            <button className="btn btn-primary" type="submit">Find</button>
          </div>
          {invalid && <p role="alert" className="mt-2 text-sm">Enter a ghost number from 1 to {ghosts.length}.</p>}
        </form>
      </div>
      <div className="mt-6 grid items-start gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-8">
        <div className="mx-auto w-full max-w-sm">
          <div role="img" aria-label={`Gary Ghosts V2 #${ghost.id}`} style={portrait(ghost.id)}
            className="aspect-square rounded-2xl bg-panel-2" />
          <div className="mt-3 grid grid-cols-5 gap-2">
            {ghosts.slice(first, first + rowSize).map((item, offset) => (
              <button key={item.id} type="button" onClick={() => select(first + offset)}
                aria-label={`Ghost #${item.id}, rank ${item.rank}`} aria-pressed={index === first + offset}
                className="cursor-pointer text-sm text-muted hover:text-bone aria-pressed:text-bone">
                <span className={`mb-1 block aspect-square rounded-lg ${index === first + offset ? "ring-2 ring-wisp ring-offset-2 ring-offset-panel" : ""}`}
                  style={portrait(item.id)} />
                #{item.id}
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between gap-1 text-sm">
            <button type="button" className="cursor-pointer py-3 disabled:opacity-40" disabled={first === 0}
              onClick={() => select(first - rowSize)}>← Previous</button>
            <span className="text-muted">{first + 1}–{first + rowSize} of {ghosts.length}</span>
            <button type="button" className="cursor-pointer py-3 disabled:opacity-40" disabled={first + rowSize >= ghosts.length}
              onClick={() => select(first + rowSize)}>Next →</button>
          </div>
        </div>
        <div>
          <div aria-live="polite" aria-atomic="true" className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-3xl">Gary Ghost #{ghost.id}</h3>
            <span className="rounded-full bg-panel-2 px-4 py-2 font-bold">OpenSea rank #{ghost.rank} of {ghosts.length}</span>
          </div>
          <table className="mt-4 w-full text-left text-sm" aria-label={`Trait frequencies for ghost ${ghost.id}`}>
            <thead className="text-muted">
              <tr><th className="py-2">Trait</th><th className="text-right">Ghosts</th><th className="text-right">Share</th></tr>
            </thead>
            <tbody>
              {selectedTraits.map(({ category, value, count }) => (
                <tr key={category} className="border-t border-hairline">
                  <th className="py-2 pr-1 font-normal">
                    <span className="text-base font-bold">{value}</span>
                    {category !== value && <span className="block text-muted lg:ml-2 lg:inline">{category}</span>}
                  </th>
                  <td className="text-right tabular-nums">{count}</td>
                  <td className="pl-2 text-right tabular-nums">{(100 * count / ghosts.length).toFixed(2)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          <a href={`https://opensea.io/assets/ethereum/${gen2Contract}/${ghost.id}`} target="_blank" rel="noreferrer"
            className="mt-5 inline-block underline underline-offset-4">View #{ghost.id} on OpenSea</a>
          <details className="mt-5 border-t border-hairline pt-4 text-sm text-muted">
            <summary className="cursor-pointer text-bone">Where do these ranks come from?</summary>
            <p className="mt-2 leading-relaxed">
              {order ? "Rankings follow OpenSea’s rarest-first order and refresh hourly."
                : "Showing a saved copy of OpenSea’s rarest-first order."}
              {" "}Trait percentages show how many of the {ghosts.length} V2 ghosts share each trait.
            </p>
          </details>
        </div>
      </div>
    </section>
  );
}
