import { useEffect, useState } from "react";
import {
  clearOsc,
  getOscEntries,
  oscStore,
  refreshOscSnapshot,
  sendTestOsc,
  setOscAutoStart,
  startOsc,
  stopOsc,
  subscribeOsc,
  type OscEntry,
} from "../lib/stores";
import { isTauri } from "../lib/tauriBridge";
import { ModalFrame, ModalHead, primaryButton } from "./Modals";
import { Icon } from "./Icons";

const readOscState = () => ({
  running: oscStore.running,
  host: oscStore.host,
  port: oscStore.port,
  allowLan: oscStore.allowLan,
  autoStart: oscStore.autoStart,
  totalMessages: oscStore.totalMessages,
  error: oscStore.error,
  entries: getOscEntries(),
});

function formatOscValue(entry: OscEntry): string {
  if (entry.values.length > 1) {
    return entry.values.slice(0, 4).map((v) => Number(v.toFixed(3))).join(", ") + (entry.values.length > 4 ? "…" : "");
  }
  if (entry.values.length === 1) {
    return String(Number(entry.values[0].toFixed(4)));
  }
  if (entry.text) return `"${entry.text}"`;
  return String(Number(entry.value.toFixed(4)));
}

export function OscModal({
  open,
  onClose,
  onToast,
}: {
  open: boolean;
  onClose: () => void;
  onToast: (message: string) => void;
}) {
  const [state, setState] = useState(readOscState);
  const [portInput, setPortInput] = useState(String(oscStore.port));
  const [allowLan, setAllowLan] = useState(oscStore.allowLan);
  const [busy, setBusy] = useState(false);
  const nativeMode = isTauri();

  useEffect(() => {
    if (!open) return;
    const refresh = () => setState(readOscState());
    setPortInput(String(oscStore.port));
    setAllowLan(oscStore.allowLan);
    refresh();
    if (nativeMode) void refreshOscSnapshot();
    const unsub = subscribeOsc(refresh);
    const id = window.setInterval(refresh, 150);
    return () => {
      unsub();
      window.clearInterval(id);
    };
  }, [nativeMode, open]);

  if (!open) return null;

  const parsedPort = Number(portInput);
  const portValid = Number.isInteger(parsedPort) && parsedPort >= 1024 && parsedPort <= 65535;
  const needsRestart = state.running && (parsedPort !== state.port || allowLan !== state.allowLan);

  const toggle = async () => {
    if (state.running && !needsRestart) {
      setBusy(true);
      try {
        await stopOsc();
        onToast("OSC-приёмник остановлен");
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!portValid) {
      onToast("Укажите порт в диапазоне 1024–65535");
      return;
    }
    setBusy(true);
    try {
      await startOsc(parsedPort, allowLan);
      onToast(
        nativeMode
          ? `OSC-приёмник слушает ${allowLan ? "0.0.0.0" : "127.0.0.1"}:${parsedPort}`
          : `OSC включён в тестовом режиме браузера (порт ${parsedPort})`,
      );
    } catch (error) {
      onToast(error instanceof Error ? error.message : "Не удалось запустить OSC-приёмник");
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    const val = Number((Math.random() * 1).toFixed(3));
    try {
      if (!state.running && portValid) {
        await startOsc(parsedPort, allowLan);
      }
      await sendTestOsc("/nodatu/test", val);
      onToast(`Отправлен тест /nodatu/test = ${val}`);
    } catch (error) {
      onToast(error instanceof Error ? error.message : "Не удалось отправить тестовый пакет");
    }
  };

  const copyAddress = async (address: string) => {
    try {
      await navigator.clipboard.writeText(address);
      onToast(`Скопировано: ${address}`);
    } catch {
      onToast(`Адрес: ${address}`);
    }
  };

  return (
    <ModalFrame onClose={onClose} width="max-w-[580px]">
      <div data-osc-modal data-osc-running={state.running ? "true" : "false"}>
        <ModalHead
          title="Настройки OSC (UDP)"
          subtitle="Прямой приём данных из Bitwig Studio и внешних контроллеров"
          icon="activity"
          onClose={onClose}
        />
        <div className="max-h-[72vh] space-y-3 overflow-y-auto p-4">
          <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.1] bg-black/20 px-3 py-2.5">
            <div className="min-w-0">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/75">Статус</p>
              <p className={`text-[13px] font-semibold ${state.running ? "text-[var(--accent)]" : "text-white/80"}`}>
                {state.running
                  ? nativeMode
                    ? `СЛУШАЕТ ${state.host}:${state.port}`
                    : `БРАУЗЕР (ТЕСТ) · ${state.port}`
                  : "ОСТАНОВЛЕН"}
              </p>
            </div>
            <span className="font-mono text-[12px] text-white/75">
              Пакетов: {state.totalMessages}
            </span>
          </div>

          <div className="grid grid-cols-[1fr_auto_auto] items-end gap-2">
            <label className="block text-[12px] text-white/85">
              UDP-порт (1024–65535)
              <input
                type="number"
                min={1024}
                max={65535}
                value={portInput}
                onChange={(event) => setPortInput(event.target.value)}
                aria-label="UDP-порт OSC"
                className="mt-1 h-9 w-full rounded-lg border border-white/15 bg-[#121614] px-3 font-mono text-[13px] text-white outline-none focus:border-[var(--accent)]/60"
              />
            </label>
            <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-white/15 bg-black/20 px-3 text-[12px] text-white/90 select-none">
              <input
                type="checkbox"
                checked={allowLan}
                onChange={(event) => setAllowLan(event.target.checked)}
                className="accent-[var(--accent)]"
              />
              LAN (0.0.0.0)
            </label>
            <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-white/15 bg-black/20 px-3 text-[12px] text-white/90 select-none" title="Автоматически запускать OSC-приёмник при открытии NodaTU">
              <input
                type="checkbox"
                checked={state.autoStart}
                onChange={(event) => setOscAutoStart(event.target.checked)}
                className="accent-[var(--accent)]"
              />
              Автозапуск
            </label>
          </div>

          {!nativeMode && (
            <p className="rounded-lg border border-amber-300/20 bg-amber-300/[0.06] px-3 py-2 text-[11px] text-[#ffcf8f]">
              Реальный UDP-сокет работает в настольном приложении NodaTU (Tauri). В браузере доступен только локальный тест кнопкой «Тест UDP».
            </p>
          )}

          {state.error && (
            <p role="alert" className="rounded-lg border border-red-400/25 bg-red-400/10 px-3 py-2 text-[12px] text-[#ffb0b0]">
              {state.error}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || (!portValid && (!state.running || needsRestart))}
              onClick={() => void toggle()}
              className={`${primaryButton} flex-1`}
            >
              <Icon name="activity" size={13} />
              {state.running
                ? needsRestart
                  ? `Перезапустить на :${parsedPort}`
                  : "Остановить OSC-приёмник"
                : "Запустить OSC-приёмник"}
            </button>
            <button
              type="button"
              disabled={busy || !portValid}
              onClick={() => void sendTest()}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-3 text-[12px] text-white/85 transition hover:bg-white/[0.1] disabled:opacity-45"
            >
              Тест UDP
            </button>
            <button
              type="button"
              disabled={state.entries.length === 0 && state.totalMessages === 0}
              onClick={() => void clearOsc()}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 text-[12px] text-white/65 transition hover:bg-white/[0.08] hover:text-white disabled:opacity-35"
            >
              Очистить
            </button>
          </div>

          <div className="rounded-lg border border-white/[0.08] bg-black/25 p-2.5">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/45">
                Принятые адреса ({state.entries.length})
              </span>
              <span className="font-mono text-[10px] text-white/35">клик «Копировать» для узла OSC</span>
            </div>
            {state.entries.length === 0 ? (
              <p className="py-3 text-center text-[11px] text-white/45">
                Пока нет сообщений. Нажмите «Тест UDP» или отправьте OSC из Bitwig Studio на 127.0.0.1:{state.port}.
              </p>
            ) : (
              <div className="max-h-[210px] space-y-1 overflow-y-auto pr-0.5">
                {state.entries.map((entry) => (
                  <div
                    key={entry.address}
                    className="flex items-center gap-2 rounded-md border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="min-w-0 flex-1 truncate font-mono text-[var(--accent)]" title={entry.address}>
                      {entry.address}
                    </span>
                    <span className="shrink-0 font-mono tabular-nums text-white/85">
                      {formatOscValue(entry)}
                    </span>
                    <span className="w-10 shrink-0 text-right font-mono text-[10px] text-white/35" title="Количество пакетов">
                      ×{entry.count}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyAddress(entry.address)}
                      className="shrink-0 rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-white/65 hover:bg-white/[0.1] hover:text-white"
                      title="Скопировать OSC-адрес"
                    >
                      Копировать
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <p className="text-[11px] leading-snug text-white/45">
            Направьте OSC-выход Bitwig Studio (например, DrivenByMoss OSC или расширение NodaTU) на{" "}
            <span className="font-mono text-white/70">127.0.0.1:{state.port}</span> — адреса появятся здесь и в узле «OSC».
          </p>
        </div>
      </div>
    </ModalFrame>
  );
}
