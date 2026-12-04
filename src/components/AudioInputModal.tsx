import { useEffect, useState } from "react";
import { audioStore, disableAudio, enableAudio, subscribeAudio } from "../lib/stores";
import type { AudioInputSource } from "../lib/stores";
import { ModalFrame, ModalHead, primaryButton } from "./Modals";
import { Icon } from "./Icons";

const snapshot = () => ({
  enabled: audioStore.enabled,
  source: audioStore.source,
  label: audioStore.label,
  error: audioStore.error,
  bands: Array.from(audioStore.bands),
  level: audioStore.level,
});

export function AudioModal({ open, onClose, onToast }: { open: boolean; onClose: () => void; onToast: (message: string) => void }) {
  const [state, setState] = useState(snapshot);
  const [source, setSource] = useState<AudioInputSource>(audioStore.source ?? "microphone");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const refresh = () => setState(snapshot());
    refresh();
    if (audioStore.source) setSource(audioStore.source);
    const unsubscribe = subscribeAudio(refresh);
    const timer = window.setInterval(refresh, 90);
    return () => { unsubscribe(); window.clearInterval(timer); };
  }, [open]);

  if (!open) return null;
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