import { useEffect, useState } from "react";
import {
  audioStore,
  disableAudio,
  enableAudio,
  getNativeAudioSources,
  isNativeAudioActive,
  listLiveAudioDevices,
  startNativeAudio,
  stopNativeAudio,
  subscribeAudio,
  type AudioDeviceInfo,
  type LiveAudioSourceState,
} from "../lib/stores";
import { isTauri } from "../lib/tauriBridge";
import { ModalFrame, ModalHead, primaryButton } from "./Modals";
import { Icon } from "./Icons";

const snapshot = () => ({
  enabled: audioStore.enabled,
  source: audioStore.source,
  label: audioStore.label,
  error: audioStore.error,
  bands: Array.from(audioStore.bands),
  level: audioStore.level,
  nativeSources: getNativeAudioSources(),
});

function NativeAudioDeviceRow({
  device,
  activeState,
  onToggle,
  busy,
}: {
  device: AudioDeviceInfo;
  activeState?: LiveAudioSourceState;
  onToggle: () => void;
  busy: boolean;
}) {
  const active = Boolean(activeState);
  const level = activeState?.level ?? 0;
  return (
    <div className={`rounded-lg border p-2.5 transition ${active ? "border-[var(--accent)]/40 bg-[var(--accent)]/[0.06]" : "border-white/[0.08] bg-black/20"}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon name={device.kind === "application" ? "panel" : device.kind === "system" ? "monitor" : "audio"} size={14} className={active ? "shrink-0 text-[var(--accent)]" : "shrink-0 text-white/45"} />
          <span className="truncate text-[12px] text-white/85" title={device.label}>{device.label}</span>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onToggle}
          className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium transition ${active ? "bg-[var(--accent)]/20 text-[var(--accent)] hover:bg-[var(--accent)]/30" : "bg-white/[0.08] text-white/80 hover:bg-white/[0.14]"}`}
        >
          {busy ? "…" : active ? "Отключить" : "Подключить"}
        </button>
      </div>
      {active && (
        <div className="mt-2 flex items-center gap-2">
          <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
            <span className="block h-full bg-[var(--accent)] transition-[width] duration-75" style={{ width: `${Math.min(100, level * 100)}%` }} />
          </span>
          <span className="w-9 text-right font-mono text-[10px] text-white/70">{level.toFixed(2)}</span>
        </div>
      )}
      {activeState?.error && <p className="mt-1.5 text-[11px] text-[#ffb0b0]">{activeState.error}</p>}
    </div>
  );
}

export function AudioModal({ open, onClose, onToast }: { open: boolean; onClose: () => void; onToast: (message: string) => void }) {
  const [state, setState] = useState(snapshot);
  const [source, setSource] = useState<"microphone" | "system">(
    audioStore.source === "system" ? "system" : "microphone",
  );
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [devices, setDevices] = useState<AudioDeviceInfo[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const nativeMode = isTauri();

  const loadDevices = async () => {
    if (!nativeMode) return;
    setLoadingDevices(true);
    try {
      const list = await listLiveAudioDevices();
      setDevices(list);
    } finally {
      setLoadingDevices(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const refresh = () => setState(snapshot());
    refresh();
    if (audioStore.source === "microphone" || audioStore.source === "system") setSource(audioStore.source);
    if (nativeMode) {
      void loadDevices();
    }
    const unsubscribe = subscribeAudio(refresh);
    const timer = window.setInterval(refresh, 90);
    return () => { unsubscribe(); window.clearInterval(timer); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nativeMode, open]);

  if (!open) return null;

  if (nativeMode) {
    const appDevices = devices.filter((d) => d.kind === "application");
    const systemDevices = devices.filter((d) => d.kind === "system");
    const micDevices = devices.filter((d) => d.kind === "microphone");
    const activeMap = new Map(state.nativeSources.map((s) => [s.id, s]));

    const toggleDevice = async (device: AudioDeviceInfo) => {
      setBusyId(device.id);
      try {
        if (isNativeAudioActive(device.id)) {
          await stopNativeAudio(device.id);
          onToast(`Отключено: ${device.label}`);
        } else {
          await startNativeAudio(device.id);
          onToast(`Подключено: ${device.label}`);
        }
      } catch (error) {
        onToast(error instanceof Error ? error.message : "Не удалось переключить аудиоустройство");
      } finally {
        setBusyId(null);
      }
    };

    return (
      <ModalFrame onClose={onClose} width="max-w-[540px]">
        <div data-audio-input data-audio-status={state.nativeSources.length > 0 ? "connected" : "disconnected"} data-audio-active={state.source ?? ""}>
          <ModalHead title="Аудиовходы (WASAPI)" subtitle="Приложения, системный звук и микрофоны — параллельно" icon="volume" onClose={onClose} />
          <div className="max-h-[70vh] space-y-3 overflow-y-auto p-4">
            <p className="text-[12px] leading-snug text-white/60">
              Можно включить <strong>несколько источников одновременно</strong> — например, изолированный звук конкретного приложения (Bitwig Studio на FL Studio ASIO / WASAPI, плеер, браузер), системный звук и микрофон. Конкретный источник также выбирается прямо внутри каждого узла «Аудио» или «Анализ аудио».
            </p>

            <div className="space-y-1.5">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/45">Приложения (изолированный звук)</p>
              {appDevices.length > 0 ? (
                appDevices.map((device) => (
                  <NativeAudioDeviceRow
                    key={device.id}
                    device={device}
                    activeState={activeMap.get(device.id)}
                    busy={busyId === device.id}
                    onToggle={() => void toggleDevice(device)}
                  />
                ))
              ) : !loadingDevices ? (
                <p className="rounded-lg border border-white/[0.06] bg-black/15 px-3 py-2 text-[11px] text-white/45">
                  Окна приложений не найдены. Запустите нужное приложение (например, Bitwig или плеер) и нажмите «Обновить список».
                </p>
              ) : null}
            </div>

            {systemDevices.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/45">Системный звук (Loopback)</p>
                {systemDevices.map((device) => (
                  <NativeAudioDeviceRow
                    key={device.id}
                    device={device}
                    activeState={activeMap.get(device.id)}
                    busy={busyId === device.id}
                    onToggle={() => void toggleDevice(device)}
                  />
                ))}
              </div>
            )}

            {micDevices.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/45">Микрофоны и входы</p>
                {micDevices.map((device) => (
                  <NativeAudioDeviceRow
                    key={device.id}
                    device={device}
                    activeState={activeMap.get(device.id)}
                    busy={busyId === device.id}
                    onToggle={() => void toggleDevice(device)}
                  />
                ))}
              </div>
            )}

            {loadingDevices && devices.length === 0 && (
              <p className="text-[12px] text-white/55">Загрузка аудиоустройств Windows…</p>
            )}

            {state.error && (
              <p role="alert" className="text-[12px] text-[#ffb0b0]">{state.error}</p>
            )}

            {!loadingDevices && devices.length === 0 && !state.error && (
              <p className="text-[12px] text-[#ffcf8f]">Не найдены аудиоустройства Windows.</p>
            )}

            <div className="flex items-center justify-between pt-1">
              <span className="font-mono text-[11px] text-white/45">
                Активно источников: {state.nativeSources.length}
              </span>
              <button
                type="button"
                disabled={loadingDevices}
                onClick={() => void loadDevices()}
                className="flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-white/70 hover:bg-white/[0.08] hover:text-white disabled:opacity-50"
              >
                <Icon name="refresh" size={12} />
                {loadingDevices ? "Загрузка…" : "Обновить список"}
              </button>
            </div>
          </div>
        </div>
      </ModalFrame>
    );
  }

  const systemSupported = typeof navigator.mediaDevices?.getDisplayMedia === "function";
  const supported = source === "system" ? systemSupported : typeof navigator.mediaDevices?.getUserMedia === "function";
  const isSelectedActive = state.enabled && state.source === source;
  const toggle = async () => {
    if (isSelectedActive) {
      disableAudio();
      onToast("Аудиовход отключён");
      return;
    }
    setBusy(true);
    try {
      await enableAudio(source);
      onToast(source === "system" ? "Системный звук подключён к аудио-узлам" : "Микрофон подключён к аудио-узлам");
    } catch (error) {
      onToast(error instanceof Error ? error.message : "Не удалось подключить звук");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame onClose={onClose} width="max-w-[480px]">
      <div data-audio-input data-audio-status={state.enabled ? "connected" : "disconnected"} data-audio-active={state.source ?? ""}>
        <ModalHead title="Аудиовход" subtitle="Источник сигнала для узлов «Аудио»" icon="volume" onClose={onClose} />
        <div className="p-4">
          <div className="mb-3 grid grid-cols-2 gap-1 rounded-lg border border-white/[0.09] bg-black/20 p-1" aria-label="Источник аудио">
            {(["microphone", "system"] as const).map((value) => (
              <button
                key={value}
                type="button"
                data-audio-source={value}
                disabled={busy}
                aria-pressed={source === value}
                onClick={() => setSource(value)}
                className={`flex h-8 items-center justify-center gap-2 rounded-md text-[12px] transition ${source === value ? "bg-[var(--accent)]/[0.12] text-[var(--accent)]" : "text-white/50 hover:bg-white/[0.04] hover:text-white/85"}`}
              ><Icon name={value === "system" ? "monitor" : "audio"} size={14} />{value === "system" ? "Системный звук" : "Микрофон"}</button>
            ))}
          </div>

          <p className="mb-3 text-[12px] text-white/60">
            {source === "system"
              ? "Выберите вкладку, окно или экран в диалоге браузера и включите «Передавать звук». Поддержка зависит от браузера и ОС; обычно доступен звук вкладки в Chrome и Edge."
              : "Разрешите доступ к микрофону. Узлы «Аудио» получат уровень и частоты выбранного входа."}
          </p>
          {!supported && <p className="mb-3 text-[12px] text-[#ffcf8f]">{source === "system" ? "Этот браузер не предоставляет захват экрана со звуком. Попробуйте Chrome или Edge на компьютере." : "Захват микрофона недоступен. Проверьте браузер и безопасное соединение (HTTPS или localhost)."}</p>}
          {state.error && <p role="alert" className="mb-3 text-[12px] text-[#ffb0b0]">{state.error}</p>}

          <div className="mb-3 rounded-lg border border-white/[0.08] bg-black/25 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] text-white/50">Анализатор частот</span>
              <span className={`font-mono text-[11px] ${state.enabled ? "text-[var(--accent)]" : "text-white/40"}`}>{busy ? "ЗАПРОС…" : state.enabled ? "ЖИВОЙ ВХОД" : "НЕТ ВХОДА"}</span>
            </div>
            <div className="flex h-16 items-end gap-[2px]" aria-label="Спектр входящего сигнала">
              {state.bands.map((value, index) => <span key={index} className="flex-1 rounded-sm bg-gradient-to-t from-[var(--accent)]/25 to-[var(--accent)]/80" style={{ height: `${state.enabled ? Math.max(3, value * 100) : 3}%` }} />)}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span className="text-[11px] text-white/40">Уровень</span>
              <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/10"><span className="block h-full bg-[var(--accent)]" style={{ width: `${state.level * 100}%` }} /></span>
              <span data-audio-level className="w-9 text-right font-mono text-[11px] text-white/70">{state.level.toFixed(2)}</span>
            </div>
          </div>

          {state.enabled && (
            <div className="mb-3 flex min-w-0 items-center justify-between gap-2 text-[12px]">
              <span className="min-w-0 truncate text-white/70" title={state.label}>{state.source === "system" ? "Система" : "Микрофон"}: {state.label}</span>
              {!isSelectedActive && <button type="button" onClick={disableAudio} className="shrink-0 text-white/45 underline underline-offset-2 hover:text-white">Отключить</button>}
            </div>
          )}
          <button type="button" data-audio-connect onClick={toggle} disabled={busy || (!supported && !isSelectedActive)} className={`${primaryButton} w-full`}>
            <Icon name="volume" size={13} />
            {busy ? "Ожидание выбора источника…" : isSelectedActive ? "Отключить аудиовход" : source === "system" ? "Подключить системный звук" : "Подключить микрофон"}
          </button>
          <p className="mt-2 text-[11px] text-white/40">{source === "system" ? "Изображение экрана не используется и не записывается. Аудио анализируется локально. Остановить захват можно здесь или в браузере." : "Звук не воспроизводится и не загружается на сервер. Для визуала подключите «Аудио» к числовому свойству."}</p>
        </div>
      </div>
    </ModalFrame>
  );
}
