import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { GRAPH_ZOOM_LEVELS } from "../lib/graphZoom";
import { TEMPLATES } from "../lib/initialGraph";
import { ACCENT_PRESETS } from "../lib/prefs";
import type { UiPrefs } from "../lib/prefs";
import { BrandMark, Icon } from "./Icons";
import { connectMidi, midiStore } from "../lib/stores";

/* ------------------------------------------------------------------ shared */

export function ModalFrame({
  children,
  onClose,
  width = "max-w-[480px]",
  tall = false,
}: {
  children: ReactNode;
  onClose: () => void;
  width?: string;
  tall?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6">
      <button
        type="button"
        aria-label="Close dialog"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-black/70 backdrop-blur-[3px]"
      />
      <div
        className={`glass-panel modal-in relative z-10 w-full ${width} ${tall ? "max-h-[88vh]" : "max-h-[86vh]"} overflow-hidden rounded-2xl`}
      >
        {children}
      </div>
    </div>
  );
}

export function ModalHead({
  title,
  subtitle,
  onClose,
  icon,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  icon?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3">
      <div className="flex items-center gap-2.5">
        {icon && (
          <span className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 bg-white/[0.04]">
            <Icon name={icon} size={13} className="text-white/70" />
          </span>
        )}
        <div>
          <h2 className="text-[14px] font-semibold leading-tight text-white">{title}</h2>
          {subtitle && <p className="mt-0.5 text-[12px] text-white/75">{subtitle}</p>}
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="grid h-8 w-8 place-items-center rounded-md text-white/75 transition hover:bg-white/[0.1] hover:text-white"
      >
        <Icon name="close" size={15} />
      </button>
    </div>
  );
}

function Toggle({ on, onChange }: { on: boolean; onChange: (value: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!on)}
      className={`relative h-[17px] w-[30px] shrink-0 rounded-full border transition ${
        on ? "border-[var(--accent)]/40 bg-[var(--accent)]/60" : "border-white/15 bg-white/10"
      }`}
    >
      <span
        className={`absolute top-[2.5px] h-[10px] w-[10px] rounded-full transition-all ${
          on ? "left-[16px] bg-[#0c1a10]" : "left-[3px] bg-white/55"
        }`}
      />
    </button>
  );
}

export const primaryButton =
  "flex h-9 items-center justify-center gap-1.5 rounded-md border border-[var(--accent)]/45 bg-[#1b3322] px-3.5 text-[13px] font-medium text-[#e4fde9] transition hover:border-[var(--accent)]/65 hover:bg-[#22402a] disabled:cursor-not-allowed disabled:opacity-40";
const secondaryButton =
  "flex h-9 items-center justify-center gap-1.5 rounded-md border border-white/15 bg-white/[0.06] px-3.5 text-[13px] text-white/90 transition hover:bg-white/[0.12] hover:text-white";
const fieldClass =
  "h-9 w-full rounded-md border border-white/15 bg-black/25 px-3 text-[13px] text-white outline-none transition placeholder:text-white/50 focus:border-[var(--accent)]/50 focus:bg-black/35";

/* --------------------------------------------------------------- shortcuts */

export function ShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  const groups = [
    {
      title: "Файл",
      rows: [
        { keys: ["⌘", "O"], label: "Открыть проект" },
        { keys: ["⌘", "S"], label: "Сохранить проект" },
      ],
    },
    {
      title: "Редактор",
      rows: [
        { keys: ["Tab"], label: "Открыть библиотеку узлов" },
        { keys: ["⌘", "Z"], label: "Отменить" },
        { keys: ["⇧", "⌘", "Z"], label: "Повторить" },
        { keys: ["⌘", "C"], label: "Скопировать выделение" },
        { keys: ["⌘", "V"], label: "Вставить" },
        { keys: ["⌫"], label: "Удалить выделение" },
        { keys: ["Esc"], label: "Закрыть окно" },
        { keys: ["I"], label: "Свойства выбранного узла" },
      ],
    },
    {
      title: "Вид",
      rows: [
        { keys: ["G"], label: "Привязка к сетке" },
        { keys: ["H"], label: "Домашний вид (весь граф)" },
        { keys: ["+"], label: "Приблизить" },
        { keys: ["−"], label: "Отдалить" },
        { keys: ["⌘", "E"], label: "Случайный проект" },
      ],
    },
    {
      title: "Nodes Library",
      rows: [
        { keys: ["Tab"], label: "Переключить семейство" },
        { keys: ["↑", "↓"], label: "Навигация по списку" },
        { keys: ["↵"], label: "Добавить выбранный узел" },
        { keys: ["Type"], label: "Поиск по названиям и описаниям" },
      ],
    },
  ];

  return (
    <ModalFrame onClose={onClose} width="max-w-[620px]" tall>
      <ModalHead
        title="Горячие клавиши"
        subtitle="Всё под рукой, без лишних движений"
        icon="command"
        onClose={onClose}
      />
      <div className="max-h-[68vh] overflow-y-auto p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {groups.map((group) => (
            <div key={group.title} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
              <div className="mb-2 font-mono text-[11px] uppercase tracking-[0.15em] text-white/25">{group.title}</div>
              {group.rows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-3 border-b border-white/[0.05] py-[7px] last:border-0"
                >
                  <span className="text-[11px] text-white/55">{row.label}</span>
                  <span className="flex shrink-0 gap-1">
                    {row.keys.map((key) => (
                      <kbd
                        key={key}
                        className="rounded border border-white/12 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-white/75"
                      >
                        {key}
                      </kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
        <p className="mt-4 text-center font-mono text-[10px] text-white/25">
          В Windows и Linux используйте Ctrl вместо ⌘
        </p>
      </div>
    </ModalFrame>
  );
}

/* ---------------------------------------------------------------- settings */

export function SettingsModal({
  open,
  onClose,
  snap,
  onToggleSnap,
  autosave,
  onToggleAutosave,
  targetFps,
  onTargetFps,
  transparency,
  onToggleTransparency,
  prefs,
  onPrefs,
  user,
  onLogout,
  onToast,
}: {
  open: boolean;
  onClose: () => void;
  snap: boolean;
  onToggleSnap: () => void;
  autosave: boolean;
  onToggleAutosave: () => void;
  targetFps: number;
  onTargetFps: (fps: number) => void;
  transparency: boolean;
  onToggleTransparency: () => void;
  prefs: UiPrefs;
  onPrefs: (prefs: UiPrefs) => void;
  user: { name: string; email: string } | null;
  onLogout: () => void;
  onToast: (message: string) => void;
}) {
  if (!open) return null;
  return (
    <ModalFrame onClose={onClose} width="max-w-[520px]" tall>
      <ModalHead title="Настройки" subtitle="Редактор, производительность и рендеринг" icon="settings" onClose={onClose} />
      <div className="max-h-[70vh] space-y-5 overflow-y-auto p-4">
        <section>
          <h3 className="mb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-white/75">Оформление интерфейса</h3>
          <div className="rounded-xl border border-white/[0.09] p-3">
            <p className="mb-2 text-[12px] text-white/85">Размер текста</p>
            <div className="mb-3 grid grid-cols-3 gap-1.5">
              {([
                { id: "compact", label: "Компактный" },
                { id: "large", label: "Крупный" },
                { id: "xlarge", label: "Очень крупный" },
              ] as const).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  data-text-scale={option.id}
                  aria-pressed={prefs.uiTextScale === option.id}
                  onClick={() => onPrefs({ ...prefs, uiTextScale: option.id })}
                  className={`flex h-9 items-center justify-center rounded-md border text-[12px] font-medium transition ${
                    prefs.uiTextScale === option.id
                      ? "border-[var(--accent)]/50 bg-[var(--accent)]/[0.14] text-[#e4fde9]"
                      : "border-white/15 bg-white/[0.04] text-white/80 hover:bg-white/[0.08] hover:text-white"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <p className="mb-2 text-[12px] text-white/85">Фон холста</p>
            <div className="grid grid-cols-4 gap-1.5">
              {([
                { id: "dots", label: "Точки" },
                { id: "grid", label: "Сетка" },
                { id: "image", label: "Изображение" },
                { id: "animated", label: "Анимация" },
              ] as const).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  data-bg-option={option.id}
                  aria-pressed={prefs.background === option.id}
                  onClick={() => onPrefs({ ...prefs, background: option.id })}
                  className={`flex h-8 items-center justify-center rounded-md border text-[11px] transition ${
                    prefs.background === option.id
                      ? "border-[var(--accent)]/45 bg-[var(--accent)]/[0.12] text-[var(--accent)]"
                      : "border-white/10 bg-white/[0.02] text-white/55 hover:text-white/85"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {prefs.background === "image" && (
              <div className="mt-2 flex items-center gap-2">
                <label className="compact-action cursor-pointer">
                  <Icon name="upload" size={11} />
                  {prefs.bgImage ? "Заменить фон" : "Загрузить фон"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    aria-label="Загрузить фон холста"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => onPrefs({ ...prefs, bgImage: String(reader.result) });
                      reader.readAsDataURL(file);
                      event.target.value = "";
                    }}
                  />
                </label>
                {prefs.bgImage && (
                  <button
                    type="button"
                    onClick={() => onPrefs({ ...prefs, bgImage: null })}
                    className="text-[11px] text-white/40 underline underline-offset-2 hover:text-white/75"
                  >
                    Удалить изображение
                  </button>
                )}
                {!prefs.bgImage && <span className="text-[11px] text-white/30">PNG/JPG хранится в этом браузере</span>}
              </div>
            )}
            <p className="mb-2 mt-3 text-[12px] text-white/65">Акцентный цвет</p>
            <div className="flex items-center gap-1.5">
              {ACCENT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  data-accent={preset}
                  aria-label={`Акцент ${preset}`}
                  title={`Акцентный цвет ${preset}`}
                  onClick={() => onPrefs({ ...prefs, accent: preset })}
                  className={`h-6 w-6 rounded-md border transition hover:scale-110 ${
                    prefs.accent === preset ? "border-white/70 ring-1 ring-white/40" : "border-white/15"
                  }`}
                  style={{ background: preset }}
                />
              ))}
              <label
                className="relative h-6 w-6 cursor-pointer overflow-hidden rounded-md border border-dashed border-white/25 transition hover:border-white/60"
                title="Свой цвет"
              >
                <input
                  type="color"
                  aria-label="Свой акцентный цвет"
                  value={prefs.accent}
                  onChange={(event) => onPrefs({ ...prefs, accent: event.target.value })}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
                <span className="absolute inset-0" style={{ background: prefs.accent }} />
              </label>
            </div>
          </div>
        </section>

        <section>
          <h3 className="mb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-white/75">Редактор</h3>
          <div className="overflow-hidden rounded-xl border border-white/[0.09]">
            <label className="flex items-center justify-between gap-4 border-b border-white/[0.08] px-3 py-2.5 text-[12px] text-white/90">Базовый зум графа
              <select aria-label="Базовый зум графа" value={prefs.baseGraphZoom} onChange={(event) => onPrefs({ ...prefs, baseGraphZoom: Number(event.target.value) })} className="rounded bg-[#151817] px-2 py-1 text-white">
                {GRAPH_ZOOM_LEVELS.map((level) => <option key={level} value={level}>{Math.round(level * 100)}%</option>)}
              </select>
            </label>
            {[
              { label: "Привязка к сетке", description: "Выравнивание узлов по сетке 13 px.", on: snap, action: onToggleSnap },
              {
                label: "Автосохранение",
                description: "Сохранять проект в браузере после каждого изменения.",
                on: autosave,
                action: onToggleAutosave,
              },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-4 border-b border-white/[0.08] px-3 py-2.5 last:border-0">
                <div>
                  <p className="text-[12px] text-white/90">{row.label}</p>
                  <p className="text-[11px] text-white/70">{row.description}</p>
                </div>
                <Toggle on={row.on} onChange={row.action} />
              </div>
            ))}
          </div>
        </section>

        <section>
          <h3 className="mb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-white/75">Производительность</h3>
          <div className="rounded-xl border border-white/[0.09] p-3">
            <p className="mb-2 text-[12px] text-white/85">Целевой FPS</p>
            <div className="grid grid-cols-3 gap-1.5">
              {[30, 60, 120].map((fps) => (
                <button
                  key={fps}
                  type="button"
                  onClick={() => onTargetFps(fps)}
                  className={`flex h-8 items-center justify-center gap-1 rounded-md border font-mono text-[11px] transition ${
                    targetFps === fps
                      ? "border-[var(--accent)]/40 bg-[var(--accent)]/[0.1] text-[#d7fbe0]"
                      : "border-white/10 bg-white/[0.02] text-white/45 hover:text-white/75"
                  }`}
                >
                  {targetFps === fps && <Icon name="check" size={10} />}
                  {fps} FPS
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-white/25">
              Более высокий FPS нагружает GPU. При пропуске кадров рендер автоматически снижает разрешение.
            </p>
          </div>
        </section>

        <section>
          <h3 className="mb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-white/25">Рендеринг</h3>
          <div className="flex items-center justify-between gap-4 rounded-xl border border-white/[0.07] px-3 py-2.5">
            <div>
              <p className="text-[12px] text-white/75">Прозрачный фон</p>
              <p className="text-[11px] text-white/30">Экспорт сохраняет альфа-канал для композитинга.</p>
            </div>
            <Toggle on={transparency} onChange={onToggleTransparency} />
          </div>
        </section>

        <section>
          <h3 className="mb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-white/25">Аккаунт</h3>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] px-3 py-2.5">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-[var(--accent)]/15 font-mono text-[11px] text-[#d7fbe0]">
                {user ? user.name.slice(0, 2).toUpperCase() : "?"}
              </span>
              <div>
                <p className="text-[12px] text-white/80">{user?.name ?? "Вы не вошли"}</p>
                <p className="text-[11px] text-white/30">{user?.email ?? "Войдите, чтобы сохранять проекты."}</p>
              </div>
            </div>
            {user ? (
              <button
                type="button"
                onClick={() => {
                  onLogout();
                  onToast("You have been logged out");
                }}
                className={secondaryButton}
              >
                Выйти
              </button>
            ) : (
              <span className="font-mono text-[11px] text-white/25">ЛОКАЛЬНЫЙ РЕЖИМ</span>
            )}
          </div>
        </section>
      </div>
      <div className="flex items-center justify-between border-t border-white/[0.07] bg-black/20 px-4 py-2.5">
        <span className="font-mono text-[10px] text-white/25">NodaTU 1.0 · сборка 2026.02</span>
        <button type="button" onClick={onClose} className={primaryButton}>
          Готово
        </button>
      </div>
    </ModalFrame>
  );
}

/* ------------------------------------------------------------------ export */

export function ExportModal({
  open,
  onClose,
  onSnapshot,
  onExportProject,
  onStartRecording,
  onToast,
  title,
}: {
  open: boolean;
  onClose: () => void;
  onSnapshot: () => void;
  onExportProject: () => void;
  onStartRecording: () => void;
  onToast: (message: string) => void;
  title: string;
}) {
  const [resolution, setResolution] = useState("1080p");
  const resolutions = [
    { id: "720p", label: "HD", dims: "1280 × 720" },
    { id: "1080p", label: "FHD", dims: "1920 × 1080" },
    { id: "4k", label: "4K", dims: "3840 × 2160" },
  ];
  if (!open) return null;
  return (
    <ModalFrame onClose={onClose} width="max-w-[520px]">
      <ModalHead title="Export" subtitle={`${title} · real-time rendering`} icon="download" onClose={onClose} />
      <div className="p-4">
        <div className="relative mb-4 overflow-hidden rounded-xl border border-white/10 bg-[radial-gradient(120%_130%_at_20%_10%,#31194a_0%,#11261a_48%,#08090a_100%)] p-3">
          <div className="pointer-events-none absolute inset-0">
            {[18, 30, 44, 60].map((size, index) => (
              <span
                key={size}
                className="absolute left-1/2 top-1/2 rounded-full border"
                style={{
                  width: `${size}%`,
                  height: `${size * 0.55}%`,
                  transform: "translate(-50%, -50%)",
                  borderColor: index % 2 ? "rgba(163,240,176,.35)" : "rgba(255,255,255,.1)",
                  boxShadow: index === 1 ? "0 0 40px rgba(163,240,176,.16) inset" : undefined,
                }}
              />
            ))}
          </div>
          <div className="relative flex h-[120px] items-center justify-center">
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/35 px-3 py-2 backdrop-blur">
              <BrandMark size={18} />
              <span className="font-mono text-[11px] tracking-[0.1em] text-white/60">ПРЕВЬЮ РЕНДЕРА</span>
            </div>
          </div>
        </div>

        <div className="mb-3">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] text-white/55">Разрешение</span>
            <span className="font-mono text-[10px] text-white/25">{resolutions.find((r) => r.id === resolution)?.dims}</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {resolutions.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setResolution(item.id)}
                className={`flex h-9 flex-col items-center justify-center rounded-md border text-[11px] transition ${
                  resolution === item.id
                    ? "border-[var(--accent)]/40 bg-[var(--accent)]/[0.08] text-[#d7fbe0]"
                    : "border-white/10 bg-white/[0.02] text-white/45 hover:text-white/75"
                }`}
              >
                <span>{item.label}</span>
                <span className="font-mono text-[10px] opacity-50">{item.id}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              onSnapshot();
              onToast(`Still frame saved · ${resolution} PNG`);
              onClose();
            }}
            className={primaryButton}
          >
            <Icon name="camera" size={12} />
            Сохранить кадр (PNG)
          </button>
          <button
            type="button"
            onClick={() => {
              onStartRecording();
              onToast("Запись начнётся в окне вывода");
            }}
            className={secondaryButton}
          >
            <Icon name="record" size={10} className="text-red-400" />
            Записать видео
          </button>
        </div>

        <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] text-white/65">Файл проекта</p>
              <p className="font-mono text-[10px] text-white/25">.nod · граф и настройки; локальные медиа в файл не включены. На другом устройстве их нужно выбрать заново.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                onExportProject();
                onClose();
              }}
              className="flex h-7 items-center gap-1.5 rounded border border-white/10 bg-white/[0.04] px-2 text-[11px] text-white/60 transition hover:text-white"
            >
              <Icon name="download" size={11} />
              Скачать .nod
            </button>
          </div>
        </div>
      </div>
    </ModalFrame>
  );
}

/* ------------------------------------------------------------------- share */

export function ShareModal({
  open,
  onClose,
  onPresent,
  onToast,
}: {
  open: boolean;
  onClose: () => void;
  onPresent: () => void;
  onToast: (message: string) => void;
}) {
  const [link] = useState("https://nodatu.app/p/lens-trails");
  const copy = async (text: string, message: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(message);
    } catch {
      onToast("Копирование недоступно в этом браузере");
    }
  };
  if (!open) return null;
  return (
    <ModalFrame onClose={onClose} width="max-w-[460px]">
      <ModalHead title="Поделиться проектом" subtitle="Любой со ссылкой может смотреть и ремиксовать" icon="share" onClose={onClose} />
      <div className="p-4">
        <div className="mb-3">
          <p className="mb-1.5 text-[11px] text-white/45">Ссылка на редактор</p>
          <div className="flex items-center gap-1.5">
            <input
              readOnly
              value={link}
              className="h-8 flex-1 rounded-md border border-white/10 bg-black/25 px-2.5 font-mono text-[11px] text-white/60 outline-none"
            />
            <button type="button" onClick={() => copy(link, "Ссылка на редактор скопирована")} className={`${primaryButton} h-8 px-2.5`}>
              <Icon name="copy" size={11} /> Копировать
            </button>
          </div>
        </div>
        <div className="mb-3 rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-white/55">Встроить рендер в реальном времени</span>
            <button
              type="button"
              onClick={() => copy(`<iframe src="https://nodatu.app/embed/lens-trails" width="1280" height="720"></iframe>`, "Код вставки скопирован")}
              className="font-mono text-[10px] text-[var(--accent)]/70 transition hover:text-[var(--accent)]"
            >
              КОПИРОВАТЬ КОД
            </button>
          </div>
          <pre className="mt-2 overflow-hidden rounded bg-black/35 px-2 py-3 font-mono text-[10px] leading-relaxed text-white/35">
            {`<iframe src="https://nodatu.app/embed/lens-trails"
  width="1280" height="720" />`}
          </pre>
        </div>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] text-white/30">
            <Icon name="lock" size={10} /> Ссылка только для чтения
          </div>
          <button
            type="button"
            onClick={() => {
              onPresent();
              onClose();
            }}
            className={secondaryButton}
          >
            <Icon name="fullscreen" size={11} /> Презентация
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

/* -------------------------------------------------------------------- auth */

export function AuthModal({
  open,
  mode,
  onModeChange,
  onClose,
  onSubmit,
}: {
  open: boolean;
  mode: "login" | "signup";
  onModeChange: (mode: "login" | "signup") => void;
  onClose: () => void;
  onSubmit: (user: { name: string; email: string }) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  if (!open) return null;

  const submit = () => {
    if (!email.includes("@") || email.length < 5) {
      setError("Enter a valid email address.");
      return;
    }
    if (password.length < 4) {
      setError("Password must be at least 4 characters.");
      return;
    }
    setError("");
    onSubmit({ name: name.trim() || email.split("@")[0] || "NodaTU artist", email });
  };

  return (
    <ModalFrame onClose={onClose} width="max-w-[740px]">
      <div className="grid sm:grid-cols-[0.9fr_1fr]">
        <div className="relative hidden overflow-hidden bg-[radial-gradient(120%_120%_at_20%_20%,#3b1c48_0%,#14291b_55%,#080a09_100%)] p-5 sm:flex sm:flex-col sm:justify-between">
          <div className="pointer-events-none absolute inset-0 opacity-60">
            <svg width="100%" height="100%" viewBox="0 0 320 420" fill="none" preserveAspectRatio="xMidYMid slice">
              <path d="M35 330C80 330 72 210 130 210s47 95 155 95" stroke="#a3f0b0" strokeOpacity=".55" strokeWidth="1" />
              <path d="M35 350C92 350 80 240 140 240s54 78 145 78" stroke="white" strokeOpacity=".12" />
              <circle cx="130" cy="210" r="16" fill="#0a0d0b" stroke="#a3f0b0" strokeOpacity=".5" />
              <circle cx="130" cy="210" r="4" fill="#a3f0b0" />
              <circle cx="35" cy="330" r="11" fill="#0a0d0b" stroke="white" strokeOpacity=".35" />
              <circle cx="285" cy="305" r="11" fill="#0a0d0b" stroke="white" strokeOpacity=".35" />
              <circle cx="250" cy="120" r="26" fill="#0a0d0b" stroke="white" strokeOpacity=".2" />
              <circle cx="250" cy="120" r="3" fill="white" fillOpacity=".6" />
            </svg>
          </div>
          <div className="relative">
            <BrandMark size={30} />
            <p className="mt-6 text-[22px] font-medium leading-[1.2] tracking-[-0.025em] text-white/90">
              Студия для
              <br />
              движущихся идей.
            </p>
            <p className="mt-2 text-[11px] leading-relaxed text-white/40">
              Сохраняйте проекты и продолжайте с того же места.
            </p>
          </div>
          <div className="relative space-y-2">
            {["Неограниченные локальные проекты", "Граф и рендер в реальном времени", "Экспорт кадров и .nod"].map((item) => (
              <div key={item} className="flex items-center gap-2 text-[11px] text-white/45">
                <Icon name="check" size={11} className="text-[var(--accent)]/80" />
                {item}
              </div>
            ))}
          </div>
        </div>

        <div className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex gap-0.5 rounded-lg border border-white/[0.08] bg-black/20 p-0.5">
              {(["login", "signup"] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    onModeChange(item);
                    setError("");
                  }}
                  className={`h-6 rounded-md px-2.5 text-[11px] transition ${
                    mode === item ? "bg-white/10 text-white" : "text-white/40 hover:text-white/70"
                  }`}
                >
                  {item === "login" ? "Log In" : "Sign Up"}
                </button>
              ))}
            </div>
            <button type="button" onClick={onClose} className="grid h-6 w-6 place-items-center rounded text-white/30 hover:text-white">
              <Icon name="close" size={13} />
            </button>
          </div>
          <h2 className="text-[20px] font-medium leading-tight tracking-[-0.02em] text-white/90">
            {mode === "login" ? "С возвращением" : "Создайте аккаунт"}
          </h2>
          <p className="mt-1 text-[11px] text-white/35">
            {mode === "login" ? "Ваш граф уже ждёт." : "Начните меньше чем за минуту."}
          </p>

          <div className="mt-4 space-y-2.5">
            {mode === "signup" && (
              <label className="block">
                <span className="mb-1 block text-[11px] text-white/45">Имя</span>
                <div className="relative">
                  <Icon name="user" size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white/25" />
                  <input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Ваше имя"
                    className={`${fieldClass} pl-8`}
                  />
                </div>
              </label>
            )}
            <label className="block">
              <span className="mb-1 block text-[11px] text-white/45">Email</span>
              <div className="relative">
                <Icon name="mail" size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white/25" />
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@studio.com"
                  className={`${fieldClass} pl-8`}
                />
              </div>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] text-white/45">Пароль</span>
              <div className="relative">
                <Icon name="lock" size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white/25" />
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                  onKeyDown={(event) => {
                    if (event.key === "Enter") submit();
                  }}
                  className={`${fieldClass} pl-8`}
                />
              </div>
            </label>
          </div>
          {error && <p className="mt-2 text-[11px] text-[#ff9b9b]">{error}</p>}
          <button type="button" onClick={submit} className={`${primaryButton} mt-3 h-9 w-full`}>
            {mode === "login" ? "Войти в NodaTU" : "Создать аккаунт"}
            <Icon name="arrowRight" size={12} />
          </button>
          <div className="my-3 flex items-center gap-2">
            <span className="h-px flex-1 bg-white/[0.08]" />
            <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-white/20">или</span>
            <span className="h-px flex-1 bg-white/[0.08]" />
          </div>
          <button
            type="button"
            onClick={() => onSubmit({ name: "Google Artist", email: "artist@gmail.com" })}
            className={`${secondaryButton} h-9 w-full`}
          >
            <Icon name="google" size={13} />
            Продолжить через Google
          </button>
          <p className="mt-3 text-center font-mono text-[11px] leading-relaxed text-white/20">
            Локальная демонстрация · данные не покидают браузер
          </p>
        </div>
      </div>
    </ModalFrame>
  );
}

/* --------------------------------------------------------------- dashboard */

export function DashboardModal({
  open,
  onClose,
  onOpenTemplate,
  onNewProject,
  projectName,
  savedAt,
  user,
  savedProjects,
  activeProjectKey,
  onOpenProject,
}: {
  open: boolean;
  onClose: () => void;
  onOpenTemplate: (template: (typeof TEMPLATES)[number]) => void;
  onNewProject: () => void;
  projectName: string;
  savedAt: string;
  user: { name: string; email: string } | null;
  savedProjects: { key: string; title: string; savedAt: string }[];
  activeProjectKey: string;
  onOpenProject: (key: string) => void;
}) {
  if (!open) return null;
  return (
    <ModalFrame onClose={onClose} width="max-w-[900px]" tall>
      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <BrandMark size={24} />
          <span className="text-[13px] font-medium text-white/90">Проекты</span>
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-white/35">
            локальное пространство
          </span>
        </div>
        <div className="flex items-center gap-2">
          {user && <span className="hidden font-mono text-[11px] text-white/35 sm:inline">{user.email}</span>}
          <button type="button" onClick={onNewProject} className={`${primaryButton} h-7`}>
            <Icon name="plus" size={11} /> Новый проект
          </button>
          <button
            type="button"
            onClick={onClose}
            className="grid h-7 w-7 place-items-center rounded-md text-white/35 transition hover:bg-white/[0.07] hover:text-white"
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      </div>
      <div className="max-h-[72vh] overflow-y-auto p-4">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <h2 className="text-[22px] font-medium tracking-[-0.025em] text-white/90">
              {user ? `Welcome back, ${user.name.split(" ")[0]}` : "Заставьте что-нибудь двигаться."}
            </h2>
            <p className="mt-1 text-[11px] text-white/35">
              Откройте недавний проект или начните с шаблона.
            </p>
          </div>
          <span className="hidden font-mono text-[10px] text-white/25 sm:inline">AUTOSAVED {savedAt}</span>
        </div>

        {savedProjects.length > 0 && (
          <section className="mb-5" aria-label="Сохранённые проекты">
            <h3 className="mb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-white/35">Сохранённые проекты</h3>
            <div className="grid gap-2 sm:grid-cols-3">
              {savedProjects.map((project) => (
                <button
                  key={project.key}
                  type="button"
                  onClick={() => onOpenProject(project.key)}
                  className="rounded-lg border border-white/[0.09] bg-white/[0.03] px-3 py-2 text-left transition hover:border-[var(--accent)]/35"
                >
                  <span className="block truncate text-[12px] text-white/80">{project.title}</span>
                  <span className="mt-1 block font-mono text-[10px] text-white/35">
                    {project.key === activeProjectKey ? "Текущий · " : ""}{project.savedAt}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        <div className="mb-5 grid gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={onClose}
            className="group col-span-1 overflow-hidden rounded-xl border border-white/[0.09] bg-white/[0.02] text-left transition hover:border-[var(--accent)]/35"
          >
            <div className="relative h-28 overflow-hidden bg-[radial-gradient(120%_130%_at_20%_10%,#3c1a45_0%,#1b2f21_52%,#080a09_100%)]">
              <div className="absolute inset-0 opacity-80">
                <svg width="100%" height="100%" viewBox="0 0 300 120" fill="none">
                  <path d="M20 96C58 96 54 44 92 44s38 50 92 50" stroke="#a3f0b0" strokeOpacity=".5" />
                  <circle cx="92" cy="44" r="8" fill="#0b0d0c" stroke="#a3f0b0" strokeOpacity=".5" />
                  <circle cx="20" cy="96" r="6" fill="#0b0d0c" stroke="white" strokeOpacity=".3" />
                  <circle cx="184" cy="94" r="6" fill="#0b0d0c" stroke="white" strokeOpacity=".3" />
                </svg>
              </div>
              <span className="absolute left-2 top-2 rounded border border-[var(--accent)]/30 bg-[#13251a]/80 px-1.5 py-0.5 font-mono text-[7px] uppercase tracking-[0.1em] text-[#cff9d6]">
                Текущий
              </span>
            </div>
            <div className="px-3 py-2.5">
              <p className="text-[12px] text-white/80">{projectName}</p>
              <p className="mt-0.5 font-mono text-[11px] text-white/25">узлов: 9 · слоёв: 2 · 60 fps</p>
            </div>
          </button>
          {TEMPLATES.slice(1, 3).map((template) => (
            <button
              key={template.id}
              type="button"
              onClick={() => onOpenTemplate(template)}
              className="group overflow-hidden rounded-xl border border-white/[0.09] bg-white/[0.02] text-left transition hover:border-white/20"
            >
              <div className={`relative h-28 overflow-hidden bg-gradient-to-br ${template.tint}`}>
                <span className="absolute left-2 top-2 rounded border border-white/10 bg-black/30 px-1.5 py-0.5 font-mono text-[7px] uppercase tracking-[0.1em] text-white/40">
                  Шаблон
                </span>
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="flex items-center gap-1.5">
                    {[0, 1, 2].map((index) => (
                      <span
                        key={index}
                        className="rounded-full border"
                        style={{
                          width: 13 + index * 8,
                          height: 13 + index * 8,
                          borderColor: index === 1 ? "rgba(163,240,176,.5)" : "rgba(255,255,255,.18)",
                          boxShadow: index === 1 ? "0 0 16px rgba(163,240,176,.25)" : undefined,
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>
              <div className="px-3 py-2.5">
                <p className="text-[12px] text-white/80">{template.name}</p>
                <p className="mt-0.5 font-mono text-[11px] text-white/25">
                  {template.author} · {template.meta}
                </p>
              </div>
            </button>
          ))}
        </div>

        <div className="mb-2 flex items-center justify-between">
          <h3 className="font-mono text-[11px] uppercase tracking-[0.16em] text-white/25">Шаблоны студии</h3>
          <a
            href="https://codalin.gitbook.io/nodalin-docs"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 font-mono text-[11px] text-white/25 transition hover:text-white/60"
          >
            ОРИГИНАЛЬНЫЕ ДОКИ NODALIN <Icon name="arrowUpRight" size={9} />
          </a>
        </div>
        <div className="grid gap-2 sm:grid-cols-4">
          {TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              onClick={() => onOpenTemplate(template)}
              className="group flex items-center gap-2.5 rounded-lg border border-white/[0.07] bg-white/[0.02] p-2 text-left transition hover:border-white/15 hover:bg-white/[0.05]"
            >
              <span className={`h-9 w-12 shrink-0 rounded-md border border-white/10 bg-gradient-to-br ${template.tint}`} />
              <span className="min-w-0">
                <span className="block truncate text-[11px] text-white/75">{template.name}</span>
                <span className="block truncate font-mono text-[10px] text-white/25">{template.meta}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-white/[0.06] bg-black/20 px-3 py-2">
          <Icon name="info" size={11} className="shrink-0 text-white/30" />
          <p className="text-[11px] leading-relaxed text-white/30">
            Projects live in this browser. Create a free account to keep versions in the cloud — this demo signs you in
            locally without sending any data.
          </p>
        </div>
      </div>
    </ModalFrame>
  );
}

/* ----------------------------------------------------------------- feedback */

export function FeedbackModal({
  open,
  onClose,
  onToast,
}: {
  open: boolean;
  onClose: () => void;
  onToast: (message: string) => void;
}) {
  const [message, setMessage] = useState("");
  if (!open) return null;
  return (
    <ModalFrame onClose={onClose} width="max-w-[420px]">
      <ModalHead title="Есть отзыв?" subtitle="Помогите сделать следующую версию NodaTU" icon="help" onClose={onClose} />
      <div className="p-4">
        <textarea
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          rows={5}
          placeholder="Что было удобно? Чего не хватило? Что добавили бы в граф?"
          className="w-full resize-none rounded-lg border border-white/10 bg-black/25 p-3 text-[12px] leading-relaxed text-white/80 outline-none placeholder:text-white/25 focus:border-[var(--accent)]/35"
        />
        <div className="mt-3 flex items-center justify-between">
          <a
            href="https://codalin.gitbook.io/nodalin-docs"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 text-[11px] text-white/30 transition hover:text-white/60"
          >
            <Icon name="book" size={10} /> Читать документацию
          </a>
          <button
            type="button"
            disabled={!message.trim()}
            onClick={() => {
              onToast("Thanks — your feedback was noted");
              onClose();
            }}
            className={primaryButton}
          >
            Отправить отзыв <Icon name="arrowRight" size={11} />
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

/* --------------------------------------------------------------------- midi */

export function MidiModal({
  open,
  onClose,
  onToast,
}: {
  open: boolean;
  onClose: () => void;
  onToast: (message: string) => void;
}) {
  const [status, setStatus] = useState(midiStore.status);
  const [inputs, setInputs] = useState<string[]>(() => [...midiStore.inputs]);
  const [values, setValues] = useState<{ key: string; value: number }[]>([]);

  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => {
      setStatus(midiStore.status);
      setInputs([...midiStore.inputs]);
      setValues([...midiStore.values.entries()].map(([key, value]) => ({ key, value })));
    }, 150);
    return () => window.clearInterval(id);
  }, [open]);

  if (!open) return null;

  const connect = async () => {
    try {
      await connectMidi();
      onToast(midiStore.inputs.length ? `MIDI connected · ${midiStore.inputs.join(", ")}` : "Доступ к MIDI разрешён · подключите устройство");
    } catch (error) {
      onToast(error instanceof Error ? error.message : "MIDI недоступен");
    }
  };

  return (
    <ModalFrame onClose={onClose} width="max-w-[440px]">
      <ModalHead title="Настройки MIDI" subtitle="Управляйте графом с железа" icon="midi" onClose={onClose} />
      <div className="p-4">
        <div className="mb-3 rounded-lg border border-white/[0.07] bg-black/20 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/60">Устройства</span>
            <span className={`font-mono text-[11px] ${status === "connected" ? "text-[var(--accent)]" : "text-white/50"}`}>
              {status === "connected" ? `${inputs.length} CONNECTED` : status === "denied" ? "ДОСТУП ЗАПРЕЩЁН" : status === "unsupported" ? "НЕ ПОДДЕРЖИВАЕТСЯ" : "НЕ ПОДКЛЮЧЕНО"}
            </span>
          </div>
          {status === "connected" && inputs.length > 0 ? (
            inputs.map((name) => (
              <div key={name} className="mb-1.5 flex items-center justify-between rounded-md border border-white/[0.08] bg-white/[0.03] px-2.5 py-2">
                <div className="flex items-center gap-2">
                  <Icon name="midi" size={14} className="text-white/60" />
                  <div>
                    <p className="text-[12px] text-white/75">{name}</p>
                    <p className="font-mono text-[11px] text-white/45">принимает CC-сообщения</p>
                  </div>
                </div>
              </div>
            ))
          ) : (
            <div className="flex flex-col items-center gap-1.5 py-3 text-center">
              <Icon name="midi" size={20} className="text-white/20" />
              <p className="text-[12px] text-white/55">
                {midiStore.supported ? "MIDI-устройства пока нет" : "Web MIDI недоступен в этом браузере"}
              </p>
              <p className="text-[11px] text-white/40">{midiStore.supported ? "Нажмите «Подключить» и разрешите доступ к MIDI." : "Без устройства узлы MIDI CC используют ползунок значения."}</p>
            </div>
          )}
        </div>
        {values.length > 0 && (
          <div className="mb-3 space-y-1.5">
            {values.slice(0, 6).map(({ key, value }) => (
              <div key={key} className="flex items-center gap-3 rounded-md border border-white/[0.06] px-2.5 py-2">
                <span className="flex-1 text-[12px] text-white/55">Channel {key.split(":")[0]} · CC {key.split(":")[1]}</span>
                <div className="h-[3px] w-24 rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-[var(--accent)]/70" style={{ width: `${(value / 127) * 100}%` }} />
                </div>
                <span className="w-6 text-right font-mono text-[11px] text-white/45">{value}</span>
              </div>
            ))}
          </div>
        )}
        <button type="button" onClick={connect} disabled={!midiStore.supported} className={`${primaryButton} w-full`}>
          <Icon name="midi" size={12} />
          {status === "connected" ? "Обновить список" : "Подключить MIDI-устройства"}
        </button>
      </div>
    </ModalFrame>
  );
}
