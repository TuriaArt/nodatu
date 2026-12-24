import type { OscEntry } from "./stores";
import type { GraphNode, OutputChannelDef } from "./types";

const STATIC_LABELS: Record<string, string> = {
  "/tempo": "Темп",
  "/play": "Играет",
  "/record": "Запись",
  "/loop": "Цикл",
  "/bar": "Такт",
  "/beat": "Доля",
  "/beat/phase": "Пульс",
  "/position": "Позиция",
  "/position/sec": "Время",
  "/timesig/num": "Размер (числ.)",
  "/timesig/den": "Размер (знам.)",
  "/master/volume": "Мастер",
  "/master/vu": "Мастер VU",
  "/nodatu/connected": "Связь",
  "/nodatu/ping": "Пинг",
  "/nodatu/pong": "Понг",
};

const TRACK_PARAM_LABELS: Record<string, string> = {
  volume: "Громк.",
  pan: "Пан.",
  mute: "Mute",
  solo: "Solo",
  vu: "VU",
};

function normalizeAddress(address: string): string {
  const trimmed = address.trim();
  if (!trimmed) return "";
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

export function parseOscChannels(raw: unknown): string[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\r\n,]+/)) {
    const addr = normalizeAddress(part);
    if (!addr || seen.has(addr)) continue;
    seen.add(addr);
    out.push(addr);
  }
  return out;
}

export function formatOscChannels(addresses: string[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of addresses) {
    const addr = normalizeAddress(raw);
    if (!addr || seen.has(addr)) continue;
    seen.add(addr);
    out.push(addr);
  }
  return out.join("\n");
}

export function isNumericOscEntry(entry: Pick<OscEntry, "values">): boolean {
  return entry.values.length > 0;
}

export function resolveOscChannelLabel(
  address: string,
  entries?: Map<string, Pick<OscEntry, "text">>
): string {
  const norm = normalizeAddress(address);
  if (!norm) return "";
  const fixed = STATIC_LABELS[norm];
  if (fixed) return fixed;

  const macroMatch = /^\/macro\/(\d+)$/.exec(norm);
  if (macroMatch) {
    const idx = macroMatch[1];
    const name = entries?.get(`/macro/${idx}/name`)?.text?.trim();
    return name || `Макрос ${idx}`;
  }

  const projectRemoteMatch = /^\/project\/remote\/(\d+)$/.exec(norm);
  if (projectRemoteMatch) {
    return `Проект ${projectRemoteMatch[1]}`;
  }

  const trackMatch = /^\/track\/(\d+)\/(volume|pan|mute|solo|vu)$/.exec(norm);
  if (trackMatch) {
    const idx = trackMatch[1];
    const param = trackMatch[2];
    const trackName = entries?.get(`/track/${idx}/name`)?.text?.trim() || `Трек ${idx}`;
    return `${trackName} · ${TRACK_PARAM_LABELS[param] ?? param}`;
  }

  const sendMatch = /^\/track\/(\d+)\/send\/(\d+)$/.exec(norm);
  if (sendMatch) {
    const idx = sendMatch[1];
    const sendIdx = sendMatch[2];
    const trackName = entries?.get(`/track/${idx}/name`)?.text?.trim() || `Трек ${idx}`;
    return `${trackName} · Send ${sendIdx}`;
  }

  return norm.slice(1);
}

export function oscHubChannels(
  node: Pick<GraphNode, "props">,
  entries?: Map<string, Pick<OscEntry, "text">>
): OutputChannelDef[] {
  return parseOscChannels(node.props?.channels).map((address) => ({
    id: address,
    label: resolveOscChannelLabel(address, entries),
    type: "number",
  }));
}
