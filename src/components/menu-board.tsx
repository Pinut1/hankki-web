"use client";
import { useState } from "react";
import type { MenuLine } from "@/lib/i18n";

export function MenuRow({ line, soldOut }: { line: MenuLine; soldOut: string }) {
  return (
    <li className={`py-4 ${line.isSoldOut ? "text-soft" : ""}`}>
      <div className="flex items-baseline gap-2">
        <span aria-hidden className={line.isSoldOut ? "opacity-40 grayscale" : ""}>{line.emoji}</span>
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <h3 className={`text-lg font-semibold ${line.isSoldOut ? "line-through" : ""}`}>{line.name}</h3>
          {line.koreanName && <span lang="ko" className="whitespace-nowrap text-sm text-soft">{line.koreanName}</span>}
        </div>
        <span aria-hidden className="min-w-4 flex-1 translate-y-[-3px] border-b border-dotted border-line" />
        <span className="shrink-0 whitespace-nowrap font-semibold tabular-nums">{line.isSoldOut ? soldOut : line.price}</span>
      </div>
      <p className="mt-1 pl-7 text-sm text-soft">{line.description}</p>
    </li>
  );
}

type Labels = Record<"all" | "notSpicy" | "vegetarian" | "soldOut" | "noMatch", string>;

export function MenuBoard({ lines, categories, labels }: { lines: MenuLine[]; categories: { id: string; name: string }[]; labels: Labels }) {
  const [category, setCategory] = useState<string | null>(null);
  const [notSpicy, setNotSpicy] = useState(false);
  const [vegetarian, setVegetarian] = useState(false);

  const shown = lines.filter((l) =>
    (!category || l.category === category) &&
    (!notSpicy || !l.tags.includes("spicy")) &&
    (!vegetarian || l.tags.includes("vegetarian")));
  const chip = (on: boolean) => `min-h-11 rounded border px-3 ${on ? "border-brand bg-brand text-on-brand" : "border-line hover:border-ink"}`;

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={!category} className={chip(!category)} onClick={() => setCategory(null)}>{labels.all}</button>
        {categories.map((c) => (
          <button key={c.id} type="button" aria-pressed={category === c.id} className={chip(category === c.id)} onClick={() => setCategory(c.id)}>{c.name}</button>
        ))}
        <span aria-hidden className="mx-1 hidden w-px bg-line sm:block" />
        <button type="button" aria-pressed={notSpicy} className={chip(notSpicy)} onClick={() => setNotSpicy((v) => !v)}>{labels.notSpicy}</button>
        <button type="button" aria-pressed={vegetarian} className={chip(vegetarian)} onClick={() => setVegetarian((v) => !v)}>{labels.vegetarian}</button>
      </div>
      <div aria-live="polite">
        {shown.length === 0 && <p className="py-10 text-soft">{labels.noMatch}</p>}
        {categories.map((c) => {
          const group = shown.filter((l) => l.category === c.id);
          return group.length > 0 && (
            <section key={c.id} className="mt-10">
              <h2 className="font-sign text-2xl">{c.name}</h2>
              <ul className="mt-2 divide-y divide-line">{group.map((l) => <MenuRow key={l.id} line={l} soldOut={labels.soldOut} />)}</ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
