import { useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { BrandMark, Icon } from "./Icons";

interface TopBarProps {
  title: string;
  onTitleChange: (title: string) => void;
  playing: boolean;
  onTogglePlay: () => void;
  layerCount: number;
  onShare: () => void;
  targetFps: number;
  onTargetFps: (fps: number) => void;
  onLearn: () => void;
  onExport: () => void;
  onAuth: (mode: "login" | "signup") => void;
  user: { name: string; email: string } | null;
  onLogout: () => void;
  onDashboard: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onNew: () => void;
  onImport: () => void;
  onExportProject: () => void;
  onRandomize: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  snap: boolean;
  onToggleSnap: () => void;
  onHomeView: () => void;
  onSettings: () => void;
  onShortcuts: () => void;
  onAudio: () => void;
  onMidi: () => void;
  autosave: boolean;
  onToggleAutosave: () => void;
  onLayers: () => void;
  layersOpen?: boolean;
  layersPanel?: ReactNode;
  /** Top-bar plug: opens every parameter of the selected node. */
  onNodeParams: () => void;
  paramsOpen?: boolean;
  /** Which modal panel is open right now — its toolbar icon gets the accent highlight. */
  activePanel?: string | null;
  onToast: (message: string) => void;
}

function IslandButton({
  icon,
  label,
  onClick,
  active,
  title,
  className = "",
  children,
}: {
  icon: string;
  label?: string;
  onClick?: () => void;
  active?: boolean;
  title?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title ?? label}
      className={`relative flex h-9 shrink-0 items-center gap-1.5 rounded-lg border text-[13px] transition ${
        active
          ? "border-[var(--accent)]/45 bg-[var(--accent)]/[0.13] px-[9.5px] text-[var(--accent)] shadow-[0_0_14px_rgba(163,240,176,0.18)]"
          : "border-transparent px-2.5 text-white/65 hover:bg-white/[0.06] hover:text-white"
      } ${className}`}
    >
      <Icon name={icon} size={15} strokeWidth={1.5} />
      {label && <span className="hidden whitespace-nowrap md:inline">{label}</span>}
      {children}
    </button>
  );
}

/** Shared pressed state for every toolbar icon: accent border, tint, glow. */
function activeIconStyle(active: boolean) {
  return active
    ? "border-[var(--accent)]/45 bg-[var(--accent)]/[0.13] text-[var(--accent)] shadow-[0_0_14px_rgba(163,240,176,0.22)]"
    : "border-transparent text-white/65 hover:bg-white/[0.06] hover:text-white";
}

export function TopBar(props: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [fpsOpen, setFpsOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const anyOpen = menuOpen || fpsOpen || userOpen || Boolean(props.layersOpen);

  const closeAll = () => {
    setMenuOpen(false);
    setFpsOpen(false);
    setUserOpen(false);
    if (props.layersOpen) props.onLayers();
  };

  const item = (
    icon: string,
    label: string,
    action: () => void,
    shortcut?: string,
    disabled = false,
    danger = false,
  ) => (
    <button
      key={label}
      type="button"
      disabled={disabled}
      onClick={() => {
        closeAll();
        action();
      }}
      className={`group flex w-full items-center gap-2.5 rounded-md px-2 py-[7px] text-left text-[12px] transition ${
        disabled
          ? "cursor-not-allowed text-white/25"
          : danger
            ? "text-[#ffb0b0]/80 hover:bg-[#ff9b9b]/10 hover:text-[#ffb0b0]"
            : "text-white/75 hover:bg-white/[0.06] hover:text-white"
      }`}
    >
      <Icon name={icon} size={13} className={disabled ? "text-white/20" : "text-white/45 group-hover:text-white/75"} />
      <span className="flex-1">{label}</span>
      {shortcut && <span className="font-mono text-[10px] text-white/25">{shortcut}</span>}
    </button>
  );

  const initials = props.user ? props.user.name.slice(0, 2).toUpperCase() : null;

  return (
    <div className={`pointer-events-none absolute inset-x-0 top-0 ${anyOpen ? "z-[75]" : "z-[45]"}`}>
      {anyOpen &&
        // Rendered outside the toolbar stacking context: it closes menus when clicking
        // the canvas, but floating panels (library, render view) keep their own gestures.
        createPortal(
          <button type="button" aria-label="Закрыть меню" onClick={closeAll} className="pointer-events-auto fixed inset-0 z-[12] cursor-default" />,
          document.body,
        )}
      <div className="flex items-start justify-between gap-2 px-2 pt-2 sm:gap-3 sm:px-3 sm:pt-3">
        <div className="toolbar-island pointer-events-auto relative flex h-[52px] items-center gap-0.5 rounded-[15px] px-2">
          <button
            type="button"
            onClick={() => props.onDashboard()}
            className="mr-0.5 grid h-9 w-9 place-items-center rounded-lg transition hover:bg-white/[0.06]"
            title="NodaTU · Проекты"
          >
            <BrandMark size={28} />
          </button>
          <button
            type="button"
            onClick={() => {
              if (props.layersOpen) props.onLayers();
              setFpsOpen(false);
              setUserOpen(false);
              setMenuOpen((value) => !value);
            }}
              className={`grid h-9 w-8 place-items-center rounded-lg border transition ${
                menuOpen ? activeIconStyle(true) : "border-transparent text-white/55 hover:bg-white/[0.06] hover:text-white"
              }`}
              title="Главное меню"
            >
              <Icon name="menu" size={16} />
            </button>
          <span className="mx-1.5 h-5 w-px bg-white/[0.1]" />
          <input
            value={props.title}
            onChange={(event) => props.onTitleChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") (event.target as HTMLInputElement).blur();
            }}
            aria-label="Название проекта"
            className="h-8 w-[72px] rounded-md border border-transparent bg-transparent px-1.5 text-[13px] font-medium text-white/85 outline-none transition hover:border-white/10 focus:border-white/20 focus:bg-black/20 sm:w-[140px]"
          />
          <button
            type="button"
            onClick={props.onTogglePlay}
            title={props.playing ? "Пауза" : "Воспроизвести"}
            className={`grid h-9 w-8 place-items-center rounded-lg border transition ${
              !props.playing ? activeIconStyle(true) : "border-transparent text-white/65 hover:bg-white/[0.06] hover:text-white"
            }`}
          >
            <Icon name={props.playing ? "pause" : "play"} size={15} />
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setFpsOpen(false);
                setUserOpen(false);
                props.onLayers();
              }}
              data-layers-button
              aria-expanded={Boolean(props.layersOpen)}
              title="Слои · выходные цепочки"
              className={`relative grid h-9 w-8 place-items-center rounded-lg border transition ${activeIconStyle(Boolean(props.layersOpen))}`}
            >
              <Icon name="layers" size={16} />
              <span className="absolute -right-0.5 top-0.5 grid h-3.5 min-w-3.5 place-items-center rounded-full border border-[#1b1d1d] bg-white/15 px-0.5 font-mono text-[9px] text-white">
                {props.layerCount}
              </span>
            </button>
            {props.layersOpen && (
              <span
                data-layers-caret
                aria-hidden="true"
                className="absolute left-1/2 top-full z-10 mt-[7px] h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-white/10 bg-[#1b1e1d]"
              />
            )}
            {props.layersOpen && props.layersPanel}
          </div>
          <button
            type="button"
            data-node-params
            onClick={() => { closeAll(); props.onNodeParams(); }}
            title="Все параметры выделенного узла"
            aria-label="Все параметры выделенного узла"
            className={`grid h-9 w-8 place-items-center rounded-lg border transition max-sm:hidden ${activeIconStyle(Boolean(props.paramsOpen))}`}
          >
            <Icon name="plug" size={16} />
          </button>
          <IslandButton icon="share" label="Поделиться" active={props.activePanel === "share"} onClick={() => { closeAll(); props.onShare(); }} className="max-sm:hidden" />
          <span className="mx-1.5 h-5 w-px bg-white/[0.1]" />
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (props.layersOpen) props.onLayers();
                setMenuOpen(false);
                setUserOpen(false);
                setFpsOpen((value) => !value);
              }}
              className={`flex h-9 items-center gap-1 rounded-lg border px-2 font-mono text-[12px] font-medium transition ${
                fpsOpen ? "border-[var(--accent)]/45 bg-[var(--accent)]/[0.13] text-[var(--accent)]" : "border-transparent text-[#e9c37a] hover:bg-white/[0.06]"
              }`}
              title="Производительность и целевой FPS"
            >
              {props.targetFps} fps
            </button>
            {fpsOpen && (
              <div className="glass-panel modal-in absolute left-0 top-11 w-[238px] rounded-xl p-2.5" data-fps-popover>
                <div className="mb-2 flex items-center justify-between px-1">
                  <span className="text-[12px] font-medium text-white/85">Производительность</span>
                  <span className="rounded border border-[var(--accent)]/25 bg-[var(--accent)]/[0.08] px-1.5 py-0.5 font-mono text-[10px] text-[#c8f6d1]">НОРМА</span>
                </div>
                <div className="mb-2 rounded-lg border border-white/[0.07] bg-black/25 px-2 py-1.5">
                  <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-white/40">
                    <span>ВРЕМЯ КАДРА</span>
                    <span className="text-white/70">{props.playing ? "4.2 мс" : "пауза"}</span>
                  </div>
                  <div className="flex h-6 items-end gap-[2px]">
                    {Array.from({ length: 28 }).map((_, index) => (
                      <span
                        key={index}
                        className="flex-1 rounded-sm bg-[var(--accent)]/50"
                        style={{ height: `${30 + Math.sin(index * 1.7) * 25 + (props.playing ? 25 : 0)}%` }}
                      />
                    ))}
                  </div>
                </div>
                <div className="px-1 pb-1 font-mono text-[10px] uppercase tracking-[0.12em] text-white/30">Целевой FPS</div>
                {[30, 60, 120].map((fps) => (
                  <button
                    key={fps}
                    type="button"
                    onClick={() => {
                      props.onTargetFps(fps);
                      props.onToast(`Целевой FPS: ${fps}`);
                    }}
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[12px] text-white/70 transition hover:bg-white/[0.06] hover:text-white"
                  >
                    <span className="font-mono">{fps} fps</span>
                    {props.targetFps === fps && <Icon name="check" size={11} className="text-[var(--accent)]" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {menuOpen && (
            <div className="glass-panel modal-in absolute left-0 top-[58px] max-h-[calc(100vh-88px)] w-[262px] overflow-y-auto rounded-xl p-1.5">
              <div className="flex items-center justify-between px-2 pb-2 pt-1">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/35">Проект</span>
                <span className={`flex items-center gap-1 font-mono text-[10px] ${props.autosave ? "text-[var(--accent)]/80" : "text-white/25"}`}>
                  <span className={`h-1 w-1 rounded-full ${props.autosave ? "bg-[var(--accent)]" : "bg-white/25"}`} />
                  {props.autosave ? "АВТОСОХРАНЕНИЕ" : "ВРУЧНУЮ"}
                </span>
              </div>
              {item("file", "Новый проект", props.onNew)}
              {item("folder", "Открыть проект…", props.onDashboard, "⌘O")}
              {item("save", "Сохранить", props.onSave, "⌘S")}
              {item("copy", "Сохранить копию", props.onSaveAs)}
              {item("upload", "Импорт проекта (.nod)", props.onImport)}
              {item("download", "Экспорт проекта (.nod)", props.onExportProject)}
              <div className="my-1.5 h-px bg-white/[0.07]" />
              <div className="px-2 pb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-white/35">Правка</div>
              {item("undo", "Отменить", props.onUndo, "⌘Z", !props.canUndo)}
              {item("redo", "Повторить", props.onRedo, "⇧⌘Z", !props.canRedo)}
              {item("dice", "Случайный граф", props.onRandomize, "⌘E")}
              <div className="my-1.5 h-px bg-white/[0.07]" />
              <div className="px-2 pb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-white/35">Вид</div>
              {item("home", "Домашний вид", props.onHomeView, "H")}
              {item("grid", `${props.snap ? "Отключить" : "Включить"} привязку к сетке`, props.onToggleSnap, "G")}
              {item("save", `${props.autosave ? "Отключить" : "Включить"} автосохранение`, props.onToggleAutosave)}
              {item("settings", "Настройки", props.onSettings)}
              {item("midi", "Настройки MIDI", props.onMidi)}
              {item("volume", "Настройки аудио", props.onAudio)}
              <div className="my-1.5 h-px bg-white/[0.07]" />
              <div className="px-2 pb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-white/35">Помощь</div>
              {item("book", "Документация", props.onLearn)}
              {item("command", "Горячие клавиши", props.onShortcuts)}
              {item("external", "Документация Nodalin ↗", () => window.open("https://codalin.gitbook.io/nodalin-docs", "_blank"))}
              {item("info", "О NodaTU", () => props.onToast("NodaTU · визуальная нод-система · v1.0"))}
              <div className="my-1.5 h-px bg-white/[0.07]" />
              {props.user
                ? item("login", "Выйти", props.onLogout, undefined, false, true)
                : item("user", "Войти в аккаунт", () => props.onAuth("login"))}
            </div>
          )}
        </div>

        <div className="toolbar-island pointer-events-auto relative flex h-[52px] shrink-0 items-center gap-1 rounded-[15px] px-2">
          <IslandButton icon="book" label="Обучение" active={props.activePanel === "learn"} onClick={() => { closeAll(); props.onLearn(); }} className="pl-2.5 pr-2.5 max-md:hidden" />
          <IslandButton icon="monitor" label="Экспорт" active={props.activePanel === "export"} onClick={() => { closeAll(); props.onExport(); }} className="max-md:hidden" />
          <span className="mx-1.5 hidden h-5 w-px bg-white/[0.1] sm:block" />
          <IslandButton
            icon="plug"
            onClick={() => { closeAll(); props.onNodeParams(); }}
            title="Все параметры выделенного узла"
            active={Boolean(props.paramsOpen)}
            className="max-sm:hidden"
          />
          <IslandButton icon="audio" active={props.activePanel === "audio"} onClick={() => { closeAll(); props.onAudio(); }} title="Настройки аудио" className="max-sm:hidden" />
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (props.layersOpen) props.onLayers();
                setMenuOpen(false);
                setFpsOpen(false);
                setUserOpen((value) => !value);
              }}
              className={`flex h-9 items-center gap-2 rounded-lg border pl-0.5 pr-2 transition hover:bg-white/[0.06] ${
                userOpen ? "border-[var(--accent)]/45 bg-[var(--accent)]/[0.13]" : "border-transparent"
              }`}
              title="Аккаунт"
            >
              <span className="grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-full border border-white/15 bg-[linear-gradient(140deg,#3a2b46,#16271c)] font-mono text-[10px] font-medium text-[#d8fbe0]">
                {initials ?? <Icon name="user" size={13} className="text-white/80" />}
              </span>
              <span className="hidden max-w-[92px] truncate text-[13px] text-white/80 sm:inline">{props.user?.name ?? "Гость"}</span>
              <Icon name="chevronDown" size={11} className="hidden text-white/35 sm:block" />
            </button>
            {userOpen && (
              <div className="glass-panel modal-in absolute right-0 top-11 w-[232px] rounded-xl p-1.5" data-account-menu>
                <div className="flex items-center gap-2.5 px-2 py-2">
                  <span className="grid h-8 w-8 place-items-center rounded-full border border-white/15 bg-[linear-gradient(140deg,#3a2b46,#16271c)] font-mono text-[10px] text-[#d8fbe0]">
                    {initials ?? <Icon name="user" size={14} className="text-white/75" />}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[12px] text-white/85">{props.user?.name ?? "Гость"}</p>
                    <p className="truncate text-[11px] text-white/40">{props.user?.email ?? "Локальный режим"}</p>
                  </div>
                </div>
                <div className="my-1 h-px bg-white/[0.07]" />
                {props.user ? (
                  <>
                    {item("folder", "Мои проекты", props.onDashboard)}
                    {item("settings", "Настройки аккаунта", props.onSettings)}
                    {item("login", "Выйти", props.onLogout, undefined, false, true)}
                  </>
                ) : (
                  <>
                    {item("login", "Войти", () => props.onAuth("login"))}
                    {item("user", "Создать аккаунт", () => props.onAuth("signup"))}
                    {item("folder", "Мои проекты", props.onDashboard)}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
