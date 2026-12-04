import { useEffect, useMemo, useRef, useState } from "react";
import { LEARNING_GROUPS, LEARNING_PAGES } from "../lib/learning";
import type { LearningLanguage, Localized } from "../lib/learning";
import { BrandMark, Icon } from "./Icons";

interface DocsModalProps {
  open: boolean;
  onClose: () => void;
}

const LANGUAGE_KEY = "nodatu-learning-language";
function readLanguage(): LearningLanguage {
  try { return localStorage.getItem(LANGUAGE_KEY) === "en" ? "en" : "ru"; }
  catch { return "ru"; }
}

const COPY = {
  title: { ru: "Обучение NodaTU", en: "Learn NodaTU" },
  search: { ru: "Поиск по обучению", en: "Search the guide" },
  shortcuts: { ru: "Горячие клавиши", en: "Shortcuts" },
  close: { ru: "Закрыть обучение", en: "Close learning" },
  previous: { ru: "Назад", en: "Previous" },
  next: { ru: "Далее", en: "Next" },
  empty: { ru: "Ничего не найдено", en: "No pages found" },
  original: { ru: "Оригинальная документация Nodalin", en: "Original Nodalin documentation" },
  start: { ru: "Начать создавать", en: "Start creating" },
  quick: { ru: "Экспресс-гайд", en: "One-minute guide" },
  tip: { ru: "Полезно знать", en: "Good to know" },
};

export function DocsModal({ open, onClose }: DocsModalProps) {
  const [language, setLanguage] = useState<LearningLanguage>(readLanguage);
  const [page, setPage] = useState("welcome");
  const [query, setQuery] = useState("");
  const contentRef = useRef<HTMLDivElement>(null);
  const t = (text: Localized) => text[language];
  const currentIndex = Math.max(0, LEARNING_PAGES.findIndex((item) => item.id === page));
  const active = LEARNING_PAGES[currentIndex];

  useEffect(() => {
    try { localStorage.setItem(LANGUAGE_KEY, language); } catch { /* preference is optional */ }
  }, [language]);

  useEffect(() => {
    const onPage = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (LEARNING_PAGES.some((item) => item.id === id)) setPage(id);
    };
    const close = () => onClose();
    window.addEventListener("nodatu-doc-page", onPage);
    window.addEventListener("nodatu-close-docs", close);
    return () => {
      window.removeEventListener("nodatu-doc-page", onPage);
      window.removeEventListener("nodatu-close-docs", close);
    };
  }, [onClose]);

  useEffect(() => { contentRef.current?.scrollTo({ top: 0 }); }, [page]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return LEARNING_PAGES.filter((item) => !q || JSON.stringify(item).toLowerCase().includes(q));
  }, [query]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-2 sm:p-5" data-learning lang={language}>
      <button type="button" aria-label={t(COPY.close)} className="absolute inset-0 cursor-default bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="glass-panel modal-in relative z-10 flex h-[88vh] max-h-[820px] w-full max-w-[1040px] flex-col overflow-hidden rounded-2xl" role="dialog" aria-label={t(COPY.title)}>
        <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2.5"><BrandMark size={24} /><span className="truncate text-[13px] font-medium text-white/90">{t(COPY.title)}</span></div>
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" onClick={() => setPage("shortcuts")} className="hidden h-7 items-center gap-1.5 rounded-md border border-white/[0.09] bg-white/[0.03] px-2.5 text-[12px] text-white/55 transition hover:text-white sm:flex"><Icon name="command" size={12} />{t(COPY.shortcuts)}</button>
            <div className="flex gap-0.5 rounded-md border border-white/10 bg-black/20 p-0.5" aria-label="Language / Язык">
              {(["ru", "en"] as const).map((lang) => (
                <button key={lang} type="button" data-learning-language={lang} aria-pressed={language === lang} onClick={() => setLanguage(lang)} className={`h-6 rounded px-2 font-mono text-[11px] transition ${language === lang ? "bg-[var(--accent)]/[0.14] text-[var(--accent)]" : "text-white/40 hover:text-white/80"}`}>{lang.toUpperCase()}</button>
              ))}
            </div>
            <button type="button" onClick={onClose} aria-label={t(COPY.close)} className="grid h-7 w-7 place-items-center rounded-md text-white/40 transition hover:bg-white/[0.07] hover:text-white"><Icon name="close" size={14} /></button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1">
          <aside className="hidden w-[226px] shrink-0 flex-col border-r border-white/[0.07] bg-black/15 sm:flex">
            <div className="p-2.5">
              <div className="relative">
                <Icon name="search" size={12} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-white/35" />
                <input data-learning-search aria-label={t(COPY.search)} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t(COPY.search)} className="h-8 w-full rounded-md border border-white/[0.08] bg-black/25 pl-7 pr-2 text-[12px] text-white/80 outline-none placeholder:text-white/35 focus:border-[var(--accent)]/35" />
              </div>
            </div>
            <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
              {Object.entries(LEARNING_GROUPS).map(([id, group]) => {
                const pages = filtered.filter((item) => item.group === id);
                if (!pages.length) return null;
                return (
                  <div key={id} className="mb-2">
                    <p className="px-2 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-white/35">{t(group)}</p>
                    {pages.map((item) => (
                      <button key={item.id} type="button" data-learning-page={item.id} aria-current={page === item.id ? "page" : undefined} onClick={() => setPage(item.id)} className={`mb-0.5 flex w-full rounded-md px-2 py-1.5 text-left text-[12px] transition ${page === item.id ? "bg-[var(--accent)]/[0.09] text-[#d7fbe0]" : "text-white/50 hover:bg-white/[0.04] hover:text-white/85"}`}>{t(item.title)}</button>
                    ))}
                  </div>
                );
              })}
              {!filtered.length && <p className="px-2 py-4 text-[12px] text-white/40">{t(COPY.empty)}</p>}
            </nav>
            <a href="https://codalin.gitbook.io/nodalin-docs" target="_blank" rel="noreferrer" className="flex items-center justify-between gap-2 border-t border-white/[0.07] p-3 text-[11px] text-white/40 transition hover:text-white/80">{t(COPY.original)}<Icon name="external" size={12} className="shrink-0" /></a>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex border-b border-white/[0.06] px-4 py-2 sm:hidden">
              <select value={page} onChange={(event) => setPage(event.target.value)} aria-label={t(COPY.title)} className="h-8 w-full rounded border border-white/10 bg-[#141716] px-2 text-[12px] text-white/80">
                {LEARNING_PAGES.map((item) => <option key={item.id} value={item.id}>{t(item.title)}</option>)}
              </select>
            </div>
            <div ref={contentRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-8 sm:py-6">
              <article data-learning-article className="mx-auto max-w-[640px]">
                <div className="mb-4 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-white/35"><span>{t(LEARNING_GROUPS[active.group])}</span><Icon name="chevronRight" size={9} /><span>{t(active.title)}</span></div>
                <h1 className="mb-2 text-[24px] font-medium tracking-tight text-white/95">{t(active.title)}</h1>
                <p className="mb-6 text-[13px] text-white/60">{t(active.lead)}</p>
                {page === "welcome" && (
                  <div className="mb-6 flex flex-wrap gap-2">
                    <button type="button" onClick={onClose} className="flex h-8 items-center gap-2 rounded-md border border-[var(--accent)]/35 bg-[var(--accent)]/[0.08] px-3 text-[12px] text-[#d8fbe0]">{t(COPY.start)}<Icon name="arrowRight" size={12} /></button>
                    <button type="button" onClick={() => setPage("speedguide")} className="h-8 rounded-md border border-white/10 px-3 text-[12px] text-white/65 transition hover:bg-white/[0.05]">{t(COPY.quick)}</button>
                  </div>
                )}
                {active.sections.map((section, index) => (
                  <section key={index} className="mb-6">
                    <h2 className="mb-2 text-[14px] font-medium text-white/90">{t(section.title)}</h2>
                    {section.paragraphs?.map((text, i) => <p key={i} className="mb-3 text-[12px] text-white/65">{t(text)}</p>)}
                    {section.items && <ul className="list-disc space-y-2 pl-4 text-[12px] text-white/65 marker:text-[var(--accent)]/65">{section.items.map((item, i) => <li key={i}>{t(item)}</li>)}</ul>}
                    {section.keys && <div>{section.keys.map((row, i) => <div key={i} className="flex items-center justify-between gap-3 border-b border-white/[0.06] py-2 text-[12px] text-white/65"><span>{t(row.label)}</span><span className="flex shrink-0 gap-1">{row.keys.map((key) => <kbd key={key} className="rounded border border-white/12 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-white/80">{key}</kbd>)}</span></div>)}</div>}
                    {section.tip && <aside className="mt-3 border-l-2 border-[var(--accent)]/45 py-1 pl-3"><p className="mb-1 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--accent)]/80">{t(COPY.tip)}</p><p className="text-[12px] text-white/60">{t(section.tip)}</p></aside>}
                  </section>
                ))}
                <div className="mt-6 flex items-center justify-between border-t border-white/[0.07] pt-4">
                  <button type="button" disabled={currentIndex === 0} onClick={() => setPage(LEARNING_PAGES[currentIndex - 1].id)} className="flex items-center gap-1.5 text-[12px] text-white/50 transition hover:text-white disabled:opacity-25"><Icon name="chevronLeft" size={12} />{t(COPY.previous)}</button>
                  <button type="button" disabled={currentIndex === LEARNING_PAGES.length - 1} onClick={() => setPage(LEARNING_PAGES[currentIndex + 1].id)} className="flex items-center gap-1.5 text-[12px] text-white/70 transition hover:text-white disabled:opacity-25">{t(COPY.next)}<Icon name="chevronRight" size={12} /></button>
                </div>
              </article>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}