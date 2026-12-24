import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { BrandMark, Icon } from "./Icons";
import type { QuickActionId } from "../lib/prefs";
import { getRenderStats, subscribeRenderStats } from "../lib/renderStats";
import { audioStore, getNativeAudioSources, oscStore, subscribeAudio, subscribeOsc } from "../lib/stores";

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
  onRandomParameters: () => void;
  onRandomNodes: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  pinnedActions: QuickActionId[];
  onTogglePin: (id: QuickActionId) => void;
  snap: boolean;
  onToggleSnap: () => void;
  onHomeView: () => void;
  onLibrary: () => void;
  onSettings: () => void;
  onShortcuts: () => void;
  onAudio: () => void;
  onMidi: () => void;
  onOsc: () => void;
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
          ? "border-[var(--accent)]/45 bg-[var(--accent)]/[0.13] px-[9.5px] text-[var(--accent)] shadow-[0_0_14px_color-mix(in_srgb,var(--accent)_22%,transparent)]"
          : "border-transparent px-2.5 text-white/65 hover:bg-white/[0.06] hover:text-white"
      } ${className}`}
    >
      <Icon name={icon} size={18} strokeWidth={1.5} />
      {label && <span className="hidden whitespace-nowrap md:inline">{label}</span>}
      {children}
    </button>
  );
}

/** Shared pressed state for every toolbar icon: accent border, tint, glow. */
function activeIconStyle(active: boolean) {
  return active
    ? "border-[var(--accent)]/45 bg-[var(--accent)]/[0.13] text-[var(--accent)] shadow-[0_0_14px_color-mix(in_srgb,var(--accent)_22%,transparent)]"
    : "border-transparent text-white/65 hover:bg-white/[0.06] hover:text-white";
}

export function TopBar(props: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [randomOpen, setRandomOpen] = useState(false);
  const [fpsOpen, setFpsOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [renderStats, setRenderStats] = useState(() => getRenderStats());
  const [audioConnected, setAudioConnected] = useState(() => getNativeAudioSources().length > 0 || audioStore.enabled);
  const [oscRunning, setOscRunning] = useState(() => oscStore.running);
  useEffect(() => subscribeRenderStats(() => setRenderStats(getRenderStats())), []);
  useEffect(() => subscribeAudio(() => setAudioConnected(getNativeAudioSources().length > 0 || audioStore.enabled)), []);
  useEffect(() => subscribeOsc(() => setOscRunning(oscStore.running)), []);
  const targetCap = Math.min(props.targetFps, 60);
  const fpsHealthy = !props.playing || renderStats.fps >= targetCap * 0.85;
  const fpsWarn = props.playing && !fpsHealthy && renderStats.fps >= 24;
  const fpsBadgeText = !props.playing ? "ПАУЗА" : fpsHealthy ? "НОРМА" : fpsWarn ? "СНИЖЕНО" : "НИЗКИЙ FPS";
  const fpsColorClass = !props.playing
    ? "text-white/55"
    : fpsHealthy
      ? "text-[var(--accent)]"
      : fpsWarn
        ? "text-[#e9c37a]"
        : "text-[#ff8f8f]";
  const historyBars = renderStats.historyMs.length >= 28
    ? renderStats.historyMs.slice(-28)
    : [...Array.from({ length: 28 - renderStats.historyMs.length }, () => 0), ...renderStats.historyMs];
  const anyOpen = menuOpen || fpsOpen || userOpen || Boolean(props.layersOpen);

  const closeAll = () => {
    setMenuOpen(false);
    setRandomOpen(false);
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

  // One descriptor per action drives both its menu row and its toolbar button.
  // Stable IDs persist across dynamic labels, e.g. enabling/disabling snap.
  const actions: Record<QuickActionId, { icon: string; label: string; action: () => void; shortcut?: string; disabled?: boolean; danger?: boolean }> = {
    new: { icon: "file", label: "Новый проект", action: props.onNew },
    open: { icon: "folder", label: "Открыть проект…", action: props.onDashboard, shortcut: "⌘O" },
    save: { icon: "save", label: "Сохранить", action: props.onSave, shortcut: "⌘S" },
    saveAs: { icon: "copy", label: "Сохранить копию", action: props.onSaveAs },
    import: { icon: "upload", label: "Импорт проекта (.nod)", action: props.onImport },
    exportProject: { icon: "download", label: "Экспорт проекта (.nod)", action: props.onExportProject },
    undo: { icon: "undo", label: "Отменить", action: props.onUndo, shortcut: "⌘Z", disabled: !props.canUndo },
    redo: { icon: "redo", label: "Повторить", action: props.onRedo, shortcut: "⇧⌘Z", disabled: !props.canRedo },
    randomParameters: { icon: "dice", label: "Рандом параметров", action: props.onRandomParameters },
    randomNodes: { icon: "dice", label: "Рандом узлов", action: props.onRandomNodes },
    randomize: { icon: "dice", label: "Случайный граф", action: props.onRandomize, shortcut: "⌘E" },
    library: { icon: "book", label: "Библиотека узлов", action: props.onLibrary, shortcut: "Tab" },
    home: { icon: "home", label: "Домашний вид", action: props.onHomeView, shortcut: "H" },
    snap: { icon: "grid", label: `${props.snap ? "Отключить" : "Включить"} привязку к сетке`, action: props.onToggleSnap, shortcut: "G" },
    autosave: { icon: "save", label: `${props.autosave ? "Отключить" : "Включить"} автосохранение`, action: props.onToggleAutosave },
    settings: { icon: "settings", label: "Настройки", action: props.onSettings },
    midi: { icon: "midi", label: "Настройки MIDI", action: props.onMidi },
    audio: { icon: "volume", label: "Настройки аудио", action: props.onAudio },
    osc: { icon: "activity", label: "Настройки OSC", action: props.onOsc },
    learn: { icon: "book", label: "Документация", action: props.onLearn },
    shortcuts: { icon: "command", label: "Горячие клавиши", action: props.onShortcuts },
    docs: { icon: "external", label: "Документация Nodalin ↗", action: () => window.open("https://codalin.gitbook.io/nodalin-docs", "_blank") },
    about: { icon: "info", label: "О NodaTU", action: () => props.onToast("NodaTU · визуальная нод-система · v1.0") },
    account: props.user
      ? { icon: "login", label: "Выйти", action: props.onLogout, danger: true }
      : { icon: "user", label: "Войти в аккаунт", action: () => props.onAuth("login") },
  };
  const mainItem = (id: QuickActionId) => {
    const { icon, label, action, shortcut, disabled, danger } = actions[id];
    const pinned = props.pinnedActions.includes(id);
    return (
      <div key={id} className="group/pin flex items-center rounded-md hover:bg-white/[0.06] focus-within:bg-white/[0.06]" data-menu-action={id}>
        <button type="button" disabled={disabled} onClick={() => { closeAll(); action(); }}
          className={`group flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-2 py-[7px] text-left text-[12px] transition ${disabled ? "cursor-not-allowed text-white/25" : danger ? "text-[#ffb0b0]/80 hover:text-[#ffb0b0]" : "text-white/75 hover:text-white"}`}>
          <Icon name={icon} size={13} className={disabled ? "text-white/20" : "text-white/45 group-hover:text-white/75"} />
          <span className="flex-1">{label}</span>
          {shortcut && <span className="font-mono text-[10px] text-white/25">{shortcut}</span>}
        </button>
        <button type="button" aria-label={`${pinned ? "Открепить" : "Закрепить"}: ${label}`} aria-pressed={pinned}
          title={pinned ? "Открепить от панели" : "Закрепить на панели"} onClick={() => props.onTogglePin(id)}
          className={`mr-1 grid h-7 w-7 shrink-0 place-items-center rounded-md transition hover:bg-white/10 focus:opacity-100 group-hover/pin:opacity-100 group-focus-within/pin:opacity-100 [@media(hover:none)]:opacity-100 ${pinned ? "text-[var(--accent)] opacity-100" : "text-white/55 opacity-0"}`}>
          <Icon name="pin" size={13} />
        </button>
      </div>
    );
  };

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
        <div className="toolbar-island pointer-events-auto relative flex h-[52px] min-w-0 items-center gap-0.5 rounded-[15px] px-2">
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
              className={`grid h-9 w-8 shrink-0 place-items-center rounded-lg border transition ${
                menuOpen ? activeIconStyle(true) : "border-transparent text-white/55 hover:bg-white/[0.06] hover:text-white"
              }`}
              title="Главное меню"
            >
              <Icon name="menu" size={19} />
            </button>
          {props.pinnedActions.length > 0 && <>
            <span className="mx-1.5 h-5 w-px shrink-0 bg-white/[0.1]" />
            <div data-quick-actions aria-label="Быстрые действия" className="flex min-w-[64px] max-w-[min(40vw,480px)] shrink items-center overflow-x-auto">
              {props.pinnedActions.map((id) => {
                const { icon, label, action, disabled } = actions[id];
                return <button key={id} type="button" data-quick-action={id} aria-label={label} title={label} disabled={disabled}
                  onClick={() => { closeAll(); action(); }}
                  className="grid h-9 w-8 shrink-0 place-items-center rounded-lg border border-transparent text-white/65 transition hover:bg-white/[0.06] hover:text-white disabled:cursor-not-allowed disabled:text-white/25 disabled:hover:bg-transparent">
                  <Icon name={icon} size={18} />
                </button>;
              })}
            </div>
          </>}
          <span className="mx-1.5 h-5 w-px shrink-0 bg-white/[0.1]" />
          <input
            value={props.title}
            onChange={(event) => props.onTitleChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") (event.target as HTMLInputElement).blur();
            }}
            aria-label="Название проекта"
            className="h-8 w-[28px] shrink-0 rounded-md border border-transparent bg-transparent px-1.5 text-[13px] font-medium text-white/85 outline-none transition hover:border-white/10 focus:border-white/20 focus:bg-black/20 min-[360px]:w-[52px] sm:w-[72px] lg:w-[140px]"
          />
          <button
            type="button"
            onClick={props.onTogglePlay}
            title={props.playing ? "Пауза" : "Воспроизвести"}
            className={`grid h-9 w-8 place-items-center rounded-lg border transition ${
              !props.playing ? activeIconStyle(true) : "border-transparent text-white/65 hover:bg-white/[0.06] hover:text-white"
            }`}
          >
            <Icon name={props.playing ? "pause" : "play"} size={18} />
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
              <Icon name="layers" size={18} />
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
            <Icon name="plug" size={18} />
          </button>
          <IslandButton icon="share" label="Поделиться" active={props.activePanel === "share"} onClick={() => { closeAll(); props.onShare(); }} className="max-lg:hidden" />
          <span className="mx-1.5 hidden h-5 w-px bg-white/[0.1] sm:block" />
          <div className="relative max-sm:hidden">
            <button
              type="button"
              onClick={() => {
                if (props.layersOpen) props.onLayers();
                setMenuOpen(false);
                setUserOpen(false);
                setFpsOpen((value) => !value);
              }}
              className={`flex h-9 items-center gap-1 whitespace-nowrap rounded-lg border px-2 font-mono text-[12px] font-medium transition ${
                fpsOpen ? "border-[var(--accent)]/45 bg-[var(--accent)]/[0.13] text-[var(--accent)]" : `border-transparent ${fpsColorClass} hover:bg-white/[0.06]`
              }`}
              title={`Реальный FPS: ${renderStats.fps} · целевой: ${props.targetFps}`}
            >
              {props.playing ? `${renderStats.fps} fps` : "пауза"}
            </button>
            {fpsOpen && (
              <div className="glass-panel modal-in absolute left-0 top-11 w-[238px] rounded-xl p-2.5" data-fps-popover>
                <div className="mb-2 flex items-center justify-between px-1">
                  <span className="text-[12px] font-medium text-white/85">Производительность</span>
                  <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                    !props.playing
                      ? "border-white/15 bg-white/[0.05] text-white/60"
                      : fpsHealthy
                        ? "border-[var(--accent)]/25 bg-[var(--accent)]/[0.08] text-[#c8f6d1]"
                        : fpsWarn
                          ? "border-[#e9c37a]/35 bg-[#e9c37a]/10 text-[#f3d499]"
                          : "border-[#ff8f8f]/35 bg-[#ff8f8f]/10 text-[#ffb0b0]"
                  }`}>{fpsBadgeText}</span>
                </div>
                <div className="mb-2 rounded-lg border border-white/[0.07] bg-black/25 px-2 py-1.5">
                  <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-white/40">
                    <span>ВРЕМЯ КАДРА</span>
                    <span className="text-white/75" data-frame-ms>{props.playing ? `${renderStats.frameMs.toFixed(1)} мс` : "пауза"}</span>
                  </div>
                  <div className="flex h-6 items-end gap-[2px]">
                    {historyBars.map((ms, index) => {
                      const pct = ms <= 0 ? 4 : Math.max(8, Math.min(100, (ms / 33.3) * 100));
                      const barClass = ms <= 16.7 ? "bg-[var(--accent)]/65" : ms <= 33.3 ? "bg-[#e9c37a]/75" : "bg-[#ff8f8f]/85";
                      return (
                        <span
                          key={index}
                          className={`flex-1 rounded-sm ${ms <= 0 ? "bg-white/10" : barClass}`}
                          style={{ height: `${pct}%` }}
                          title={ms > 0 ? `${ms.toFixed(1)} мс` : undefined}
                        />
                      );
                    })}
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
              {(["new", "open", "save", "saveAs", "import", "exportProject"] as QuickActionId[]).map(mainItem)}
              <div className="my-1.5 h-px bg-white/[0.07]" />
              <div className="px-2 pb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-white/35">Правка</div>
              {(["undo", "redo"] as QuickActionId[]).map(mainItem)}
              <div>
                <button type="button" aria-label="Рандомизация" aria-expanded={randomOpen} onClick={() => setRandomOpen((value) => !value)} className="flex w-full items-center gap-2.5 rounded-md px-2 py-[7px] text-left text-[12px] text-white/75 hover:bg-white/[0.06]">
                  <Icon name="dice" size={13} className="text-white/45" /><span className="flex-1">Рандомизация</span><span aria-hidden="true">›</span>
                </button>
                <div className={randomOpen ? "ml-3 border-l border-white/10 pl-1" : "hidden"}>
                  {(["randomParameters", "randomNodes", "randomize"] as QuickActionId[]).map(mainItem)}
                </div>
              </div>
              <div className="my-1.5 h-px bg-white/[0.07]" />
              <div className="px-2 pb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-white/35">Вид</div>
              {(["library", "home", "snap", "autosave", "settings", "midi", "audio", "osc"] as QuickActionId[]).map(mainItem)}
              <div className="my-1.5 h-px bg-white/[0.07]" />
              <div className="px-2 pb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-white/35">Помощь</div>
              {(["learn", "shortcuts", "docs", "about"] as QuickActionId[]).map(mainItem)}
              <div className="my-1.5 h-px bg-white/[0.07]" />
              {mainItem("account")}
            </div>
          )}
        </div>

        <div className="toolbar-island pointer-events-auto relative flex h-[52px] shrink-0 items-center gap-1 rounded-[15px] px-2">
          <IslandButton icon="book" label="Обучение" active={props.activePanel === "learn"} onClick={() => { closeAll(); props.onLearn(); }} className="pl-2.5 pr-2.5 max-lg:hidden" />
          <IslandButton icon="monitor" label="Экспорт" active={props.activePanel === "export"} onClick={() => { closeAll(); props.onExport(); }} className="max-lg:hidden" />
          <span className="mx-1.5 hidden h-5 w-px bg-white/[0.1] sm:block" />
          <IslandButton
            icon="plug"
            onClick={() => { closeAll(); props.onNodeParams(); }}
            title="Все параметры выделенного узла"
            active={Boolean(props.paramsOpen)}
            className="max-sm:hidden"
          />
          <IslandButton
            icon="audio"
            active={props.activePanel === "audio"}
            onClick={() => { closeAll(); props.onAudio(); }}
            title={audioConnected ? "Настройки аудио · подключено" : "Настройки аудио"}
            className={`max-sm:hidden ${audioConnected && props.activePanel !== "audio" ? "!text-[#ffd47e]" : ""}`}
          >
            {audioConnected && (
              <span
                data-audio-active-dot
                aria-hidden="true"
                className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#f0c451] shadow-[0_0_8px_rgba(240,196,81,0.9)]"
              />
            )}
          </IslandButton>
          <IslandButton
            icon="activity"
            active={props.activePanel === "osc"}
            onClick={() => { closeAll(); props.onOsc(); }}
            title={oscRunning ? `Настройки OSC (UDP) · :${oscStore.port}` : "Настройки OSC (UDP)"}
            className="max-sm:hidden"
          >
            {oscRunning && (
              <span
                data-osc-active-dot
                aria-hidden="true"
                className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[var(--accent)] shadow-[0_0_6px_var(--accent)]"
              />
            )}
          </IslandButton>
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
                {initials ?? <Icon name="user" size={16} className="text-white/80" />}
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
