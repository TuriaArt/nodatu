import { AudioSnapshotReader, type AudioSnapshot } from "./audioSnapshot";
import { frequencyLevel } from "./audioAnalysis";
import { isTauri, tauriInvoke } from "./tauriBridge";

/* Shared live-input state read by the render engine (Audio and MIDI CC nodes). */

export type AudioInputSource = "microphone" | "system" | "application";

export interface AudioDeviceInfo {
  id: string;
  label: string;
  kind: AudioInputSource;
  isDefault: boolean;
}

export interface LiveAudioSourceState {
  id: string;
  label: string;
  kind: AudioInputSource;
  sampleRate: number;
  fftSize: number;
  rms: number;
  level: number;
  bands: number[];
  frequencyData: Uint8Array<ArrayBuffer>;
  error?: string | null;
}

export const audioStore = {
  level: 0,
  bands: new Float32Array(40),
  enabled: false,
  source: null as AudioInputSource | null,
  label: "",
  error: "",
};

const nativeSources = new Map<string, LiveAudioSourceState>();
let nativePollTimer = 0;
let nativePollInFlight = false;
let legacyActiveNativeId: string | null = null;

const snapshotReader = new AudioSnapshotReader();
let audioContext: AudioContext | null = null;
let audioStream: MediaStream | null = null;
let analyserNode: AnalyserNode | null = null;
let analysisAnalyserNode: AnalyserNode | null = null;
let audioRaf = 0;
let audioRequest = 0;
const audioListeners = new Set<() => void>();

export function subscribeAudio(listener: () => void): () => void {
  audioListeners.add(listener);
  return () => { audioListeners.delete(listener); };
}

const publishAudio = () => audioListeners.forEach((listener) => listener());

export function isLiveDeviceId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (value.startsWith("system:") || value.startsWith("mic:") || value.startsWith("app:"))
  );
}

export async function listLiveAudioDevices(): Promise<AudioDeviceInfo[]> {
  if (isTauri()) {
    try {
      const list = await tauriInvoke<AudioDeviceInfo[]>("list_audio_devices");
      if (audioStore.error) {
        audioStore.error = "";
        publishAudio();
      }
      return list;
    } catch (error) {
      audioStore.error = error instanceof Error ? error.message : String(error);
      publishAudio();
      return [];
    }
  }
  return [
    { id: "system:default", label: "Системный звук (браузер)", kind: "system", isDefault: true },
    { id: "mic:default", label: "Микрофон (браузер)", kind: "microphone", isDefault: true },
  ];
}

export function getNativeAudioSources(): LiveAudioSourceState[] {
  return Array.from(nativeSources.values());
}

export function isNativeAudioActive(deviceId: string): boolean {
  return nativeSources.has(deviceId);
}

function syncLegacyStoreFromNative() {
  if (audioStream) return;
  const preferred =
    (legacyActiveNativeId && nativeSources.get(legacyActiveNativeId)) ||
    Array.from(nativeSources.values()).find((s) => s.kind === "application" || s.kind === "system") ||
    Array.from(nativeSources.values())[0];

  if (!preferred) {
    if (audioStore.enabled) {
      audioStore.enabled = false;
      audioStore.source = null;
      audioStore.label = "";
      audioStore.level = 0;
      audioStore.bands.fill(0);
    }
    return;
  }

  audioStore.enabled = true;
  audioStore.source = preferred.kind;
  audioStore.label = preferred.label;
  audioStore.level = preferred.level;
  for (let i = 0; i < audioStore.bands.length; i += 1) {
    audioStore.bands[i] = preferred.bands[i] ?? 0;
  }
}

function ensureNativePollLoop() {
  if (!isTauri() || nativePollTimer) return;
  nativePollTimer = window.setInterval(async () => {
    if (nativePollInFlight || nativeSources.size === 0) return;
    nativePollInFlight = true;
    try {
      const payloads = await tauriInvoke<
        Array<{
          id: string;
          label: string;
          kind: AudioInputSource;
          sampleRate: number;
          fftSize: number;
          rms: number;
          level: number;
          bands: number[];
          frequencyData: number[];
          error?: string | null;
        }>
      >("get_audio_snapshots");

      const seen = new Set<string>();
      for (const item of payloads) {
        seen.add(item.id);
        nativeSources.set(item.id, {
          id: item.id,
          label: item.label,
          kind: item.kind,
          sampleRate: item.sampleRate,
          fftSize: item.fftSize,
          rms: item.rms,
          level: item.level,
          bands: item.bands,
          frequencyData: new Uint8Array(item.frequencyData),
          error: item.error ?? null,
        });
      }
      for (const id of Array.from(nativeSources.keys())) {
        if (!seen.has(id)) nativeSources.delete(id);
      }
      syncLegacyStoreFromNative();
      publishAudio();
      if (nativeSources.size === 0) stopNativePollLoop();
    } catch {
      // Keep polling gently on transient IPC errors.
    } finally {
      nativePollInFlight = false;
    }
  }, 33);
}

function stopNativePollLoop() {
  if (nativePollTimer) {
    window.clearInterval(nativePollTimer);
    nativePollTimer = 0;
  }
}

export async function startNativeAudio(deviceId: string): Promise<AudioDeviceInfo> {
  if (!isTauri()) {
    const kind: AudioInputSource = deviceId.startsWith("system:") ? "system" : "microphone";
    await enableAudio(kind);
    return { id: deviceId, label: audioStore.label || kind, kind, isDefault: true };
  }
  const info = await tauriInvoke<AudioDeviceInfo>("start_audio_capture", { deviceId });
  if (!nativeSources.has(info.id)) {
    nativeSources.set(info.id, {
      id: info.id,
      label: info.label,
      kind: info.kind,
      sampleRate: 48000,
      fftSize: 2048,
      rms: 0,
      level: 0,
      bands: Array(40).fill(0),
      frequencyData: new Uint8Array(1024),
      error: null,
    });
  }
  syncLegacyStoreFromNative();
  ensureNativePollLoop();
  publishAudio();
  return info;
}

export async function stopNativeAudio(deviceId: string): Promise<void> {
  if (!isTauri()) {
    disableAudio();
    return;
  }
  nativeSources.delete(deviceId);
  if (legacyActiveNativeId === deviceId) legacyActiveNativeId = null;
  try {
    await tauriInvoke("stop_audio_capture", { deviceId });
  } catch {
    // Ignore stop error if already stopped
  }
  if (nativeSources.size === 0) stopNativePollLoop();
  syncLegacyStoreFromNative();
  publishAudio();
}

function releaseAudio() {
  const oldStream = audioStream;
  const oldContext = audioContext;
  audioStream = null;
  audioContext = null;
  audioStore.enabled = false;
  audioStore.source = null;
  audioStore.label = "";
  audioStore.level = 0;
  audioStore.bands.fill(0);
  if (audioRaf) cancelAnimationFrame(audioRaf);
  audioRaf = 0;
  oldStream?.getTracks().forEach((track) => track.stop());
  analyserNode?.disconnect();
  analyserNode = null;
  analysisAnalyserNode?.disconnect();
  analysisAnalyserNode = null;
  if (oldContext && oldContext.state !== "closed") void oldContext.close().catch(() => undefined);
}

export async function enableAudio(input: "microphone" | "system" = "microphone"): Promise<void> {
  if (isTauri()) {
    const deviceId = input === "system" ? "system:default" : "mic:default";
    audioStore.error = "";
    try {
      const info = await startNativeAudio(deviceId);
      legacyActiveNativeId = info.id;
      syncLegacyStoreFromNative();
      publishAudio();
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Не удалось подключить аудиовход.";
      audioStore.error = message;
      publishAudio();
      throw new Error(message);
    }
  }

  if (audioStore.enabled && audioStore.source === input) return;
  const request = ++audioRequest;
  audioStore.error = "";
  publishAudio();
  let stream: MediaStream | null = null;
  let context: AudioContext | null = null;
  try {
    if (!navigator.mediaDevices || typeof AudioContext === "undefined") throw new Error("Аудиозахват недоступен. Откройте приложение в поддерживаемом браузере по HTTPS или localhost.");
    if (input === "system" && !navigator.mediaDevices.getDisplayMedia) throw new Error("Захват системного звука не поддерживается этим браузером. Попробуйте Chrome или Edge на компьютере.");
    if (input === "microphone" && !navigator.mediaDevices.getUserMedia) throw new Error("Микрофон недоступен в этом браузере.");

    context = new AudioContext();
    const resumed = context.resume().catch(() => undefined);
    if (input === "system") {
      const options: DisplayMediaStreamOptions & { systemAudio: string; windowAudio: string; selfBrowserSurface: string; surfaceSwitching: string } = {
        video: { frameRate: 1 },
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        systemAudio: "include",
        windowAudio: "system",
        selfBrowserSurface: "exclude",
        surfaceSwitching: "include",
      };
      // Screen Capture requires video: true. The video track stays disabled; only audio is analysed.
      stream = await navigator.mediaDevices.getDisplayMedia(options);
      stream.getVideoTracks().forEach((track) => { track.enabled = false; });
    } else {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    }
    if (!stream.getAudioTracks().length) throw new Error("В выбранном источнике нет аудиодорожки. Выберите вкладку или экран и включите «Передавать звук». Если этой опции нет, браузер или ОС не поддерживает такой захват.");
    await resumed;
    if (request !== audioRequest) throw new DOMException("Захват отменён", "AbortError");

    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.72;
    const analysisAnalyser = context.createAnalyser();
    analysisAnalyser.fftSize = 2048;
    analysisAnalyser.smoothingTimeConstant = 0.35;
    const source = context.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
    source.connect(analyser);
    source.connect(analysisAnalyser);
    // Keep the old input until its replacement was granted and has a usable audio track.
    releaseAudio();
    audioStream = stream;
    audioContext = context;
    analyserNode = analyser;
    analysisAnalyserNode = analysisAnalyser;
    audioStore.enabled = true;
    audioStore.source = input;
    audioStore.label = stream.getAudioTracks()[0].label || (input === "system" ? "Системный звук" : "Микрофон");
    const currentStream = stream;
    const ended = () => {
      if (audioStream !== currentStream) return;
      disableAudio();
    };
    stream.getTracks().forEach((track) => track.addEventListener("ended", ended, { once: true }));

    const data = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      if (analyserNode !== analyser || !audioStore.enabled) return;
      analyser.getByteFrequencyData(data);
      const n = Math.min(data.length, 80);
      let sum = 0;
      for (let i = 0; i < n; i += 1) sum += data[i];
      audioStore.level = Math.min(1, (sum / (n * 255)) * 2.4);
      for (let i = 0; i < audioStore.bands.length; i += 1) {
        const index = Math.floor(Math.pow(i / audioStore.bands.length, 1.55) * (data.length - 1));
        audioStore.bands[i] = data[index] / 255;
      }
      audioRaf = requestAnimationFrame(tick);
    };
    tick();
    publishAudio();
  } catch (error) {
    stream?.getTracks().forEach((track) => track.stop());
    if (context && context !== audioContext && context.state !== "closed") void context.close().catch(() => undefined);
    const err = error as { name?: string; message?: string };
    const message = err.name === "NotAllowedError" ? "Доступ не разрешён или выбор источника отменён. Повторите подключение и разрешите передачу звука."
      : err.name === "NotFoundError" ? "Источник звука не найден. Проверьте устройство или выберите другую вкладку."
      : err.name === "NotReadableError" ? "Источник занят или недоступен для захвата. Выберите другой источник."
      : err.name === "InvalidStateError" ? "Вернитесь на активную вкладку и нажмите кнопку подключения ещё раз. Браузер требует непосредственного действия пользователя."
      : err.name === "NotSupportedError" ? "Этот способ захвата звука не поддерживается браузером или операционной системой."
      : err.name === "AbortError" ? "Подключение аудио отменено."
      : err.message || "Не удалось подключить аудиовход.";
    if (request === audioRequest) { audioStore.error = message; publishAudio(); }
    throw new Error(message);
  }
}

function resolveNativeSource(sourceId?: string): LiveAudioSourceState | null {
  if (sourceId && isLiveDeviceId(sourceId)) {
    return nativeSources.get(sourceId) ?? null;
  }
  if (nativeSources.size === 0) return null;
  if (legacyActiveNativeId && nativeSources.has(legacyActiveNativeId)) {
    return nativeSources.get(legacyActiveNativeId) ?? null;
  }
  return Array.from(nativeSources.values()).find((s) => s.kind === "application" || s.kind === "system") ?? Array.from(nativeSources.values())[0] ?? null;
}

export function liveAudioSnapshot(sourceId?: string): AudioSnapshot | null {
  const native = resolveNativeSource(sourceId);
  if (native) {
    return {
      frequencyData: native.frequencyData,
      sampleRate: native.sampleRate,
      fftSize: native.fftSize,
      rms: native.rms,
    };
  }
  if (sourceId && isLiveDeviceId(sourceId)) return null;
  return audioStore.enabled && analysisAnalyserNode && audioContext?.state === "running"
    ? snapshotReader.read(analysisAnalyserNode, audioContext.sampleRate)
    : null;
}

export function liveAudioLevel(minHz: number, maxHz: number, sourceId?: string): number {
  const native = resolveNativeSource(sourceId);
  if (native) {
    return frequencyLevel(native.frequencyData, native.sampleRate, native.fftSize, minHz, maxHz);
  }
  if (sourceId && isLiveDeviceId(sourceId)) return 0;
  if (!audioStore.enabled || !analyserNode || !audioContext || audioContext.state !== "running") return 0;
  const data = new Uint8Array(analyserNode.frequencyBinCount);
  analyserNode.getByteFrequencyData(data);
  return frequencyLevel(data, audioContext.sampleRate, analyserNode.fftSize, minHz, maxHz);
}

export function disableAudio(): void {
  if (isTauri() && legacyActiveNativeId) {
    void stopNativeAudio(legacyActiveNativeId);
  }
  audioRequest += 1;
  releaseAudio();
  syncLegacyStoreFromNative();
  audioStore.error = "";
  publishAudio();
}

type MidiInput = { name: string; onmidimessage: ((event: { data: Uint8Array }) => void) | null };
type MidiAccess = { inputs: Map<string, MidiInput> };
type MidiNavigator = Navigator & { requestMIDIAccess?: () => Promise<MidiAccess> };

export const midiStore = {
  supported: typeof navigator !== "undefined" && typeof (navigator as MidiNavigator).requestMIDIAccess === "function",
  status: "idle" as "idle" | "connected" | "denied" | "unsupported",
  inputs: [] as string[],
  values: new Map<string, number>(),
};

let midiAccess: MidiAccess | null = null;

function bindInputs() {
  if (!midiAccess) return;
  midiStore.inputs = [];
  midiAccess.inputs.forEach((input: MidiInput) => {
    midiStore.inputs.push(input.name || "MIDI input");
    input.onmidimessage = (event) => {
      const [status, cc, value] = event.data;
      if ((status & 0xf0) === 0xb0) midiStore.values.set(`${(status & 0x0f) + 1}:${cc}`, value);
    };
  });
}

export async function connectMidi(): Promise<void> {
  const nav = navigator as MidiNavigator;
  if (typeof nav.requestMIDIAccess !== "function") {
    midiStore.status = "unsupported";
    throw new Error("Web MIDI is not available in this browser");
  }
  try {
    midiAccess = (await nav.requestMIDIAccess()) as unknown as MidiAccess;
    bindInputs();
    midiStore.status = "connected";
  } catch {
    midiStore.status = "denied";
    throw new Error("MIDI access was denied");
  }
}

export function disconnectMidi(): void {
  midiAccess?.inputs.forEach((input: MidiInput) => {
    input.onmidimessage = null;
  });
  midiAccess = null;
  midiStore.status = "idle";
  midiStore.inputs = [];
  midiStore.values.clear();
}
