import { isAudioNodeType } from "./lib/audioSnapshot";
import { adoptSelectionBypass, forgetGroupBypass, frameBypassKey, removeGroupNodes, selectionBypassKey, toggleGroupBypass, toggleNodeBypass } from "./lib/groupActions";
import { randomizeNodes, randomizeParameters } from "./lib/randomizeSelection";
import { randomGraph } from "./lib/randomGraph";
import { findNodePlacement, type PlacementRect } from "./lib/nodePlacement";
import { fitGraphToRegions, graphViewRegions, stepGraphZoom, type GraphBounds } from "./lib/graphZoom";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { GraphEditor, nodeAnnotationScale, nodeBox, type PendingLink } from "./components/GraphEditor";
import { Icon } from "./components/Icons";
import { NodeLibrary } from "./components/NodeLibrary";
import { AvailableNodes } from "./components/AvailableNodes";
import { LayersPanel } from "./components/LayersMenu";
import { buildLayerChains, promoteNewLayers, reorderLayerGraph } from "./lib/layers";
import { PropertiesPanel } from "./components/PropertiesPanel";
import { RenderView } from "./components/RenderView";
import type { RenderHandle } from "./components/GraphRenderer";
import { TopBar } from "./components/TopBar";
import {
  AuthModal,
  DashboardModal,
  ExportModal,
  FeedbackModal,
  MidiModal,
  SettingsModal,
  ShareModal,
  ShortcutsModal,
} from "./components/Modals";
import { DocsModal } from "./components/DocsModal";
import { AudioModal } from "./components/AudioInputModal";
import { OscModal } from "./components/OscModal";
import { DEFAULT_RENDER, INITIAL_GRAPH } from "./lib/initialGraph";
import type { Template } from "./lib/initialGraph";
import { blendInputLabel, blendInputName, blendVisibleInputDefs } from "./lib/blendInputs";
import { NODE_MAP, adjacentConnectionProperty, adjacentOutputChannel, availableConnectionProps, compatiblePropsForNode, defaultProps, findTargetProp, isMultiOutputNode, nodeOutputChannels } from "./lib/nodes";
import { parseOscChannels } from "./lib/oscChannels";
import { autoStartOscIfEnabled, isLiveDeviceId, oscStore, syncGraphLiveAudio } from "./lib/stores";
import { nodeSuggestions } from "./lib/nodeSuggestions";
import { insertIntoWire, recordWireInsertion } from "./lib/wireInsertion";
import { replaceGraphNode } from "./lib/nodeReplacement";
import { readPrefs, savePrefs } from "./lib/prefs";
import type { UiPrefs } from "./lib/prefs";
import { hasRenderableOutput } from "./lib/engine";
import { useMediaAssets } from "./hooks/useMediaAssets";
import { disposeFileAudio, syncFileAudio, unlockFileAudio } from "./lib/audioFiles";
import { deleteMedia, isLocalMedia, saveMedia } from "./lib/mediaAssets";
import { parseProjectImport, PROJECT_FILE_VERSION, readGraph } from "./lib/projectImport";
import type { Connection, Graph, GraphNode, ModalName, PropValue, RenderSettings, Vec2, ViewState } from "./lib/types";
import { normalizeRenderSettings } from "./lib/renderSettings";

const STORAGE_KEY = "nodatu-project-v1";
const SLOT_PREFIX = `${STORAGE_KEY}:slot:`;
const ACTIVE_PROJECT_KEY = "nodatu-active-project-v1";

function isProjectKey(key: string): boolean {
  return key === STORAGE_KEY || key.startsWith(SLOT_PREFIX);
}

function readActiveProjectKey(): string {
  try {
    const key = window.localStorage.getItem(ACTIVE_PROJECT_KEY);
    if (key && isProjectKey(key) && window.localStorage.getItem(key) !== null) return key;
  } catch {
    // Fall back to the legacy project when storage is unavailable.
  }
  return STORAGE_KEY;
}

function newProjectKey(): string {
  let key: string;
  do {
    key = `${SLOT_PREFIX}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  } while (window.localStorage.getItem(key) !== null);
  return key;
}

interface ProjectSnapshot {
  graph: Graph;
  title: string;
  settings: RenderSettings;
  savedAt: string;
}

interface HistoryState {
  past: Graph[];
  present: Graph;
  future: Graph[];
}

type HistoryAction = { type: "commit"; next: Graph } | { type: "undo" } | { type: "redo" } | { type: "load"; graph: Graph };

function historyReducer(state: HistoryState, action: HistoryAction): HistoryState {
  switch (action.type) {
    case "commit":
      return { past: [...state.past.slice(-49), state.present], present: action.next, future: [] };
    case "undo":
      if (!state.past.length) return state;
      return {
        past: state.past.slice(0, -1),
        present: state.past[state.past.length - 1],
        future: [state.present, ...state.future].slice(0, 50),
      };
    case "redo":
      if (!state.future.length) return state;
      return { past: [...state.past, state.present], present: state.future[0], future: state.future.slice(1) };
    case "load":
      return { past: [], present: action.graph, future: [] };
    default:
      return state;
  }
}

const normalizeSettings = normalizeRenderSettings;

type StoredProjectResult =
  | { status: "ok"; project: ProjectSnapshot; skipped: number }
  | { status: "missing" | "unreadable" };

type StorageProtection = { kind: "recovered"; skipped: number } | { kind: "unreadable" } | null;

function readStoredProject(key: string): StoredProjectResult {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return { status: "missing" };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { status: "unreadable" };
    const data = parsed as Record<string, unknown>;
    const graph = readGraph(data.graph, true);
    if (!graph.ok) return { status: "unreadable" };
    const settings = data.settings && typeof data.settings === "object" && !Array.isArray(data.settings)
      ? data.settings as Partial<RenderSettings>
      : undefined;
    return {
      status: "ok",
      skipped: graph.skipped,
      project: {
        graph: graph.graph,
        title: typeof data.title === "string" ? data.title : "Lens Trails",
        settings: normalizeSettings(settings),
        savedAt: typeof data.savedAt === "string" ? data.savedAt : "just now",
      },
    };
  } catch {
    return { status: "unreadable" };
  }
}

function listStoredProjects(): { key: string; title: string; savedAt: string }[] {
  try {
    return Object.keys(window.localStorage)
      .filter(isProjectKey)
      .flatMap((key) => {
        const result = readStoredProject(key);
        return result.status === "ok" ? [{ key, title: result.project.title, savedAt: result.project.savedAt }] : [];
      });
  } catch {
    return [];
  }
}

/** Object URLs only live for this session; never persist them. */
function withoutSessionMedia(graph: Graph): Graph {
  return {
    ...graph,
    nodes: graph.nodes.map((node) => {
      if (typeof node.props.src !== "string" || !node.props.src.startsWith("blob:")) return node;
      const props = { ...node.props };
      delete props.src;
      return { ...node, props };
    }),
  };
}

const timeNow = () => new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

let nodeCounter = 0;
function makeNode(type: string, x: number, y: number): GraphNode {
  const def = NODE_MAP[type];
  nodeCounter += 1;
  return {
    id: `n-${type.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString(36)}-${nodeCounter}`,
    type,
    x,
    y,
    shape: def?.shape ?? "circle",
    icon: def?.icon ?? "circle",
    fill: "none",
    size: def?.size ?? 56,
    props: defaultProps(type),
  };
}


export default function App() {
  const [initial] = useState(() => {
    const key = readActiveProjectKey();
    return { key, result: readStoredProject(key) };
  });
  const [projectKey, setProjectKey] = useState(initial.key);
  const [storageProtection, setStorageProtection] = useState<StorageProtection>(() =>
    initial.result.status === "unreadable" ? { kind: "unreadable" }
      : initial.result.status === "ok" && initial.result.skipped ? { kind: "recovered", skipped: initial.result.skipped }
      : null,
  );
  const initialProject = initial.result.status === "ok" ? initial.result.project : null;
  const [history, historyDispatch] = useReducer(historyReducer, {
    past: [],
    present: initialProject?.graph ?? INITIAL_GRAPH,
    future: [],
  });
  const graph = history.present;
  const [title, setTitle] = useState(initialProject?.title ?? "Lens Trails");
  const [renderSettings, setRenderSettings] = useState<RenderSettings>(() => normalizeSettings(initialProject?.settings ?? DEFAULT_RENDER));
  const [view, setView] = useState<ViewState>(() => ({ x: 0, y: 34, scale: readPrefs().baseGraphZoom }));
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [libraryDocked, setLibraryDocked] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem("nodatu-library-docked-v1");
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem("nodatu-library-docked-v1", String(libraryDocked));
    } catch {
      /* ignore */
    }
  }, [libraryDocked]);
  const [replaceNodeId, setReplaceNodeId] = useState<string | null>(null);
  const [libraryAnchor, setLibraryAnchor] = useState<Vec2 | null>(null);
  useEffect(() => { if (!libraryOpen) setLibraryAnchor(null); }, [libraryOpen]);
  const [libraryFocus, setLibraryFocus] = useState(0);
  const [inspectorPinned, setInspectorPinned] = useState(false);
  const [inspectorVisible, setInspectorVisible] = useState(true);
  useEffect(() => {
    if (inspectorPinned && selectedIds.length) setInspectId(selectedIds[selectedIds.length - 1]);
  }, [inspectorPinned, selectedIds]);
  const [layersOpen, setLayersOpen] = useState(false);
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null);
  const [layerPreviewOrder, setLayerPreviewOrder] = useState<string[] | null>(null);
  const [layerFeedback, setLayerFeedback] = useState<{ label: string; detail: string } | null>(null);
  const [recordSignal, setRecordSignal] = useState(0);
  const [recording, setRecording] = useState(false);
  const [pendingLink, setPendingLink] = useState<PendingLink | null>(null);
  const [modal, setModal] = useState<ModalName>(null);
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [user, setUser] = useState<{ name: string; email: string } | null>(null);
  const [playing, setPlaying] = useState(true);
  const [presenting, setPresenting] = useState(false);
  const [snap, setSnap] = useState(false);
  const [autosave, setAutosave] = useState(true);
  const [targetFps, setTargetFps] = useState(60);
  const [savedAt, setSavedAt] = useState(initialProject?.savedAt ?? "not saved yet");
  const [uiPrefs, setUiPrefs] = useState<UiPrefs>(readPrefs);
  const [toastState, setToastState] = useState<{ id: number; message: string } | null>(null);
  const toastTimer = useRef<number | null>(null);
  const clipboard = useRef<{ nodes: GraphNode[]; connections: Connection[] }>({ nodes: [], connections: [] });
  const renderRef = useRef<RenderHandle | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const graphRef = useRef(graph);
  graphRef.current = graph;
  const projectRef = useRef(projectKey);
  projectRef.current = projectKey;
  const mediaRevision = useRef({ graph, projectKey, value: 0 });
  if (mediaRevision.current.graph !== graph || mediaRevision.current.projectKey !== projectKey) {
    mediaRevision.current = { graph, projectKey, value: mediaRevision.current.value + 1 };
  }
  const mediaRequests = useRef(new Map<string, symbol>());
  const { graph: mediaGraph, statuses: mediaStatuses } = useMediaAssets(graph);
  const renderGraph = useMemo(() => layerPreviewOrder ? reorderLayerGraph(mediaGraph, layerPreviewOrder) : mediaGraph, [mediaGraph, layerPreviewOrder]);

  useEffect(() => { syncFileAudio(mediaGraph, playing); }, [mediaGraph, playing]);
  useEffect(() => () => disposeFileAudio(), []);
  useEffect(() => { void autoStartOscIfEnabled(); }, []);
  const liveAudioKey = useMemo(() => {
    const ids = new Set<string>();
    for (const node of graph.nodes) {
      if (node.bypassed || !isAudioNodeType(node.type)) continue;
      const source = node.props._audioSource;
      if (isLiveDeviceId(source)) ids.add(source);
    }
    return [...ids].sort().join("|");
  }, [graph.nodes]);
  useEffect(() => {
    if (!liveAudioKey) return;
    let cancelled = false;
    const ids = liveAudioKey.split("|");
    void syncGraphLiveAudio(ids).then((remapped) => {
      if (cancelled || !Object.keys(remapped).length) return;
      const current = graphRef.current;
      let changed = false;
      const nodes = current.nodes.map((node) => {
        if (!isAudioNodeType(node.type)) return node;
        const src = node.props._audioSource;
        if (typeof src !== "string" || !(src in remapped)) return node;
        changed = true;
        return { ...node, props: { ...node.props, _audioSource: remapped[src] } };
      });
      if (changed) historyDispatch({ type: "commit", next: { ...current, nodes } });
    });
    return () => { cancelled = true; };
  }, [liveAudioKey]);

  useEffect(() => {
    if (!layerFeedback) return;
    const timer = window.setTimeout(() => setLayerFeedback(null), 3500);
    return () => window.clearTimeout(timer);
  }, [layerFeedback]);

  const toast = (message: string) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToastState({ id: Date.now(), message });
    toastTimer.current = window.setTimeout(() => setToastState(null), 2800);
  };

  const commit = (next: Graph) => historyDispatch({ type: "commit", next });

  const attachMedia = async (nodeId: string, file: File) => {
    if (isAudioNodeType(graphRef.current.nodes.find((node) => node.id === nodeId)?.type ?? "")) unlockFileAudio();
    const request = Symbol();
    mediaRequests.current.set(nodeId, request);
    const initialGraph = graphRef.current;
    const initialProject = projectRef.current;
    const initialRevision = mediaRevision.current.value;
    try {
      const src = await saveMedia(file);
      if (mediaRequests.current.get(nodeId) !== request) {
        void deleteMedia(src).catch(() => undefined);
        return;
      }
      mediaRequests.current.delete(nodeId);
      // Never apply a completed asynchronous upload to a changed graph/project,
      // including one that was changed and then restored with undo.
      if (mediaRevision.current.value !== initialRevision || graphRef.current !== initialGraph || projectRef.current !== initialProject) {
        void deleteMedia(src).catch(() => undefined);
        toast("Граф изменился во время сохранения файла — выберите файл заново");
        return;
      }
      commit({ ...initialGraph, nodes: initialGraph.nodes.map((node) => node.id === nodeId
        ? { ...node, props: { ...node.props, src } } : node) });
      toast(`Файл «${file.name}» сохранён в браузере`);
    } catch {
      if (mediaRequests.current.get(nodeId) !== request) return;
      mediaRequests.current.delete(nodeId);
      toast("Не удалось сохранить файл в браузере. Проверьте доступность хранилища и свободное место");
    }
  };
  const detachMedia = (nodeId: string) => {
    mediaRequests.current.delete(nodeId);
    updateNodeProp(nodeId, "src", "");
  };

  const snapshot = useMemo(() => ({ graph: withoutSessionMedia(graph), title, settings: renderSettings }), [graph, title, renderSettings]);

  useEffect(() => {
    document.documentElement.style.setProperty("--accent", uiPrefs.accent);
    document.documentElement.dataset.uiText = uiPrefs.uiTextScale;
    savePrefs(uiPrefs);
  }, [uiPrefs]);

  useEffect(() => {
    // Never overwrite damaged storage merely by opening or editing the recovered graph.
    if (!autosave || storageProtection) return;
    const id = window.setTimeout(() => {
      try {
        window.localStorage.setItem(projectKey, JSON.stringify({ ...snapshot, savedAt: timeNow() }));
        setSavedAt(timeNow());
      } catch {
        /* storage can be unavailable */
      }
    }, 700);
    return () => window.clearTimeout(id);
  }, [snapshot, autosave, projectKey, storageProtection]);

  const saveProject = (copy = false) => {
    if (!copy && storageProtection?.kind === "unreadable") {
      toast("Повреждённый проект защищён: сохраните копию или создайте новый проект");
      return;
    }
    const nextTitle = copy ? `${title} copy` : title;
    let newKey: string | null = null;
    try {
      newKey = copy ? newProjectKey() : null;
      const savedTime = timeNow();
      window.localStorage.setItem(newKey ?? projectKey, JSON.stringify({ ...snapshot, title: nextTitle, savedAt: savedTime }));
      if (newKey) {
        window.localStorage.setItem(ACTIVE_PROJECT_KEY, newKey);
        setProjectKey(newKey);
        setTitle(nextTitle);
      }
      setSavedAt(savedTime);
      setStorageProtection(null);
      toast(copy ? `Сохранено как «${nextTitle}»` : "Проект сохранён в браузере");
    } catch {
      if (newKey) {
        try { window.localStorage.removeItem(newKey); } catch { /* storage is unavailable */ }
      }
      toast("Не удалось сохранить — хранилище недоступно");
    }
  };

  const openStoredProject = (key: string) => {
    if (key === projectKey) { setModal(null); return; }
    if (storageProtection && !window.confirm("Изменения текущего графа не сохранены. Открыть другой проект без сохранения?")) return;
    const result = readStoredProject(key);
    if (result.status !== "ok") { toast("Не удалось открыть сохранённый проект"); return; }
    const { project } = result;
    try {
      // Flush a pending autosave, but never overwrite a damaged original.
      if (autosave && !storageProtection) window.localStorage.setItem(projectKey, JSON.stringify({ ...snapshot, savedAt: timeNow() }));
      window.localStorage.setItem(ACTIVE_PROJECT_KEY, key);
    } catch {
      toast("Не удалось открыть проект — хранилище недоступно");
      return;
    }
    setProjectKey(key);
    setStorageProtection(result.skipped ? { kind: "recovered", skipped: result.skipped } : null);
    historyDispatch({ type: "load", graph: project.graph });
    fitGraph(project.graph, uiPrefs.baseGraphZoom);
    setTitle(project.title);
    setRenderSettings(normalizeSettings(project.settings));
    setSavedAt(project.savedAt);
    setSelectedIds([]);
    setInspectId(null);
    setPendingLink(null);
    setModal(null);
    toast(`Открыт проект «${project.title}»`);
  };

  const importProject = () => importInputRef.current?.click();

  const onImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = ""; // Allow selecting the same file again after an unsuccessful import.
    if (!file) return;
    try {
      const result = parseProjectImport(await file.text());
      if (!result.ok) {
        toast(`Импорт отклонён: ${result.error}`);
        return;
      }
      const { graph: imported, title: importedTitle, settings } = result.project;
      historyDispatch({ type: "load", graph: imported });
      fitGraph(imported, uiPrefs.baseGraphZoom);
      setTitle(importedTitle);
      setRenderSettings(normalizeSettings(settings));
      setSelectedIds([]);
      setInspectId(null);
      setPendingLink(null);
      toast(`Импортирован ${file.name}`);
    } catch {
      toast("Не удалось прочитать файл проекта");
    }
  };

  const downloadProject = () => {
    try {
      const data = JSON.stringify({ app: "NodaTU", version: PROJECT_FILE_VERSION, title, settings: renderSettings, graph: withoutSessionMedia(graph) }, null, 2);
      const blob = new Blob([data], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${title.toLowerCase().replace(/\s+/g, "-") || "nodatu"}.nod`;
      anchor.click();
      URL.revokeObjectURL(url);
      toast(graph.nodes.some((node) => isLocalMedia(node.props.src))
        ? ".nod не содержит локальные медиа: на другом устройстве выберите файлы заново"
        : "Проект экспортирован в .nod");
    } catch {
      toast("Ошибка экспорта");
    }
  };

  const saveStill = () => {
    const data = renderRef.current?.capture();
    if (!data) {
      toast("Превью скрыто — сначала добавьте узел-источник");
      return;
    }
    const anchor = document.createElement("a");
    anchor.href = data;
    anchor.download = `${title.toLowerCase().replace(/\s+/g, "-") || "nodatu"}-still.png`;
    anchor.click();
    toast("Кадр сохранён в PNG");
  };

  const fitContent = (bounds: GraphBounds, preserveVisible: boolean, maxScale = 3) => {
    const canvas = document.querySelector<HTMLElement>("[data-graph-canvas]");
    const rect = canvas?.getBoundingClientRect();
    const width = rect?.width || window.innerWidth, height = rect?.height || window.innerHeight;
    const left = rect?.left ?? 0, top = rect?.top ?? 0;
    const viewport = { left: 16, top: 72, right: Math.max(48, width - 16), bottom: Math.max(104, height - 28) };
    const obstacles: GraphBounds[] = [];
    document.querySelectorAll<HTMLElement>("[data-node-library], [data-render-view] > .render-window, [data-properties], [data-layers-panel]").forEach((element) => {
      const r = element.getBoundingClientRect();
      if (r.width && r.height) obstacles.push({ left: r.left - left - 8, top: r.top - top - 8, right: r.right - left + 8, bottom: r.bottom - top + 8 });
    });
    const regions = graphViewRegions(viewport, obstacles);
    const result = fitGraphToRegions(bounds, regions.length ? regions : [viewport], view, preserveVisible ? view.scale : maxScale, preserveVisible);
    setView(result.view);
    return { view: result.view, fits: regions.length > 0 && result.fits };
  };

  const fitGraph = (content: Graph, maxScale = 3, fixedScale = false) => {
    if (!content.nodes.length) return;
    let scale = maxScale;
    for (let i = 0; i < 12; i++) {
      const bounds = {
        left: Math.min(...content.nodes.map((node) => node.x - Math.max(nodeBox(node).w / 2 + 90, ((NODE_MAP[node.type]?.label.length ?? 12) * 8 + 16) / (2 * nodeAnnotationScale(node, scale))))),
        right: Math.max(...content.nodes.map((node) => node.x + Math.max(nodeBox(node).w / 2 + 90, ((NODE_MAP[node.type]?.label.length ?? 12) * 8 + 16) / (2 * nodeAnnotationScale(node, scale))))),
        top: Math.min(...content.nodes.map((node) => node.y - nodeBox(node).h / 2)) - 90,
        bottom: Math.max(...content.nodes.map((node) => {
          const connected = new Set(content.connections.filter((wire) => wire.to === node.id).map((wire) => wire.property));
          const ports = (NODE_MAP[node.type]?.props ?? []).filter((prop) => prop.type === "number" && connected.has(prop.name)).length
          + (node.type === "Blend" ? blendVisibleInputDefs(graph.connections, node.id).length : 0);
          return node.y + nodeBox(node).h / 2 + Math.max(90, (ports * 20 + 26) / nodeAnnotationScale(node, scale) + 7);
        })),
      };
      const result = fitContent(bounds, false, maxScale);
      if (fixedScale && result.view.scale !== maxScale) {
        const cx = (bounds.left + bounds.right) / 2, cy = (bounds.top + bounds.bottom) / 2;
        setView({ scale: maxScale, x: result.view.x + cx * (result.view.scale - maxScale), y: result.view.y + cy * (result.view.scale - maxScale) });
        break;
      }
      if (result.view.scale >= scale) {
        if (!result.fits) toast("Весь граф не помещается в доступной области при минимальном масштабе 25%");
        break;
      }
      scale = result.view.scale;
    }
  };
  const fitView = () => fitGraph(graph);

  useEffect(() => {
    if (initialProject) fitGraph(initialProject.graph, uiPrefs.baseGraphZoom);
    // Only the initial load is handled here; subsequent opens fit their own graph.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const zoomBy = (direction: 1 | -1) => {
    const rect = document.querySelector<HTMLElement>("[data-graph-canvas]")?.getBoundingClientRect();
    const cx = (rect && rect.width > 0 ? rect.width : window.innerWidth) / 2;
    const cy = (rect && rect.height > 0 ? rect.height : window.innerHeight) / 2;
    setView((current) => {
      const scale = stepGraphZoom(current.scale, direction);
      const worldX = (cx - current.x) / current.scale;
      const worldY = (cy - current.y) / current.scale;
      return { scale, x: cx - worldX * scale, y: cy - worldY * scale };
    });
  };

  const connectionFor = (from: GraphNode, to: GraphNode, property?: string, channel?: string): Connection | null => {
    const options = compatiblePropsForNode(graph, from.type, to);
    const occupied = new Set(graph.connections.filter((c) => c.to === to.id).map((c) => c.property));
    const isBlendFigure = to.type === "Blend" && NODE_MAP[from.type]?.outputs === "figure";
    const prop = property
      ? options.find((item) => item.name === property && !occupied.has(item.name))
        ?? (isBlendFigure ? options.find((item) => !occupied.has(item.name)) : undefined)
      : options.find((item) => !occupied.has(item.name));
    if (!prop) return null;
    const channels = nodeOutputChannels(from);
    if (isMultiOutputNode(from.type) && !channels.length) return null;
    return {
      id: `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      from: from.id,
      to: to.id,
      property: prop.name,
      ...(channels.length ? { channel: channels.some((item) => item.id === channel) ? channel : channels[0].id } : {}),
      accent: NODE_MAP[from.type]?.outputs === "figure" ? "scene" : undefined,
    };
  };

  const addConnection = (fromId: string, toId: string, property?: string, channel?: string) => {
    const from = graph.nodes.find((node) => node.id === fromId);
    const to = graph.nodes.find((node) => node.id === toId);
    if (!from || !to) return;
    const connection = connectionFor(from, to, property, channel);
    if (!connection) {
      toast(`Нет свободного совместимого входа у ${NODE_MAP[to.type]?.label ?? to.type}`);
      return;
    }
    commit({ ...graph, connections: [...graph.connections, connection] });
    const targetLabel = to.type === "Blend" ? blendInputLabel(connection.property) ?? connection.property : connection.property;
    toast(`Связь: ${NODE_MAP[from.type]?.label ?? from.type} → ${targetLabel}`);
  };

  const setPending = (pending: PendingLink | null) => {
    if (pending) setLibraryFocus(0);
    setPendingLink(pending);
    setLibraryAnchor(null);
  };

  const addNode = (type: string) => {
    const def = NODE_MAP[type];
    if (!def) return;
    if (replaceNodeId) {
      const previous = graph.nodes.find((item) => item.id === replaceNodeId);
      if (!previous) { setReplaceNodeId(null); return; }
      const node = makeNode(type, previous.x, previous.y);
      const result = replaceGraphNode(graph, replaceNodeId, node);
      if (!result) return;
      commit(promoteNewLayers(result.graph, [node.id]));
      setSelectedIds([node.id]);
      if (inspectId === replaceNodeId) { setInspectId(node.id); setInspectorVisible(true); }
      if (activeLayerId === replaceNodeId) setActiveLayerId(null);
      setReplaceNodeId(null);
      setLibraryOpen(false);
      toast(result.detached ? `Узел заменён · отключено связей: ${result.detached}` : "Узел заменён · связи сохранены");
      return;
    }
    const target = pendingLink ? graph.nodes.find((item) => item.id === pendingLink.from) : undefined;
    const suggestion = target && pendingLink ? nodeSuggestions(target, graph, pendingLink.direction ?? "output").find((item) => item.def.type === type) : undefined;
    let anchor: Vec2 | null = libraryAnchor;
    if (!anchor) {
      const root = document.querySelector<HTMLElement>("[data-graph-canvas]");
      const bounds = root?.getBoundingClientRect();
      const left = bounds?.left ?? 0, top = bounds?.top ?? 0;
      const width = bounds?.width || window.innerWidth, height = bounds?.height || window.innerHeight;
      const elements = new Map([...document.querySelectorAll<HTMLElement>("[data-node-id]")].map((element) => [element.dataset.nodeId, element]));
      const sceneNodes: PlacementRect[] = [];
      const nodes: PlacementRect[] = graph.nodes.map((existing) => {
        const w = nodeBox(existing).w * view.scale;
        const h = nodeBox(existing).h * view.scale;
        const x = existing.x * view.scale + view.x, y = existing.y * view.scale + view.y;
        const body = { left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 };
        sceneNodes.push(body);
        const full = { ...body, bottom: body.bottom + 26 };
        elements.get(existing.id)?.querySelectorAll<HTMLElement>("[data-node-label], [data-param-ports]").forEach((element) => {
          const rect = element.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            full.left = Math.min(full.left, rect.left - left); full.right = Math.max(full.right, rect.right - left);
            full.top = Math.min(full.top, rect.top - top); full.bottom = Math.max(full.bottom, rect.bottom - top);
          }
        });
        return full;
      });
      const panels: PlacementRect[] = [{ left: 0, top: 0, right: width, bottom: Math.min(64, height) }];
      document.querySelectorAll<HTMLElement>("[data-node-library], [data-render-view] > .render-window, [data-properties], [data-layers-panel]").forEach((element) => {
        const rect = element.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) panels.push({ left: rect.left - left, top: rect.top - top, right: rect.right - left, bottom: rect.bottom - top });
      });
      const requested = pendingLink && (target && suggestion?.flow === "into" ? { x: target.x - 180, y: target.y + 110 } : pendingLink.point);
      const preferred = requested ? { x: requested.x * view.scale + view.x, y: requested.y * view.scale + view.y } : undefined;
      const newBox = nodeBox({ type, expanded: false });
      const nodeWidth = Math.max(newBox.w * view.scale, def.label.length * 8 + 16);
      const position = findNodePlacement({ width, height, scale: view.scale, nodes, sceneNodes, panels, nodeWidth, nodeHeight: newBox.h * view.scale, labelHeight: 26, preferred });
      if (!position) { toast("Нет свободного места в видимой области — переместите панели или уменьшите масштаб"); return; }
      anchor = { x: (position.x - view.x) / view.scale, y: (position.y - view.y) / view.scale };
    }
    const node = makeNode(type, anchor.x, anchor.y);
    let next: Graph = { ...graph, nodes: [...graph.nodes, node] };
    let connected = false;
    if (pendingLink) {
      if (target && suggestion) {
        const connection = suggestion.flow === "into"
          ? connectionFor(node, target, suggestion.property)
          : connectionFor(target, node, suggestion.property, pendingLink.channel);
        if (connection) {
          next = { ...next, connections: [...next.connections, connection] };
          connected = true;
        }
      }
      setPendingLink(null);
    }
    commit(promoteNewLayers(next, [node.id]));
    setSelectedIds([node.id]);
    setInspectId(null);
    if (libraryAnchor) setLibraryOpen(false);
    setLibraryAnchor(null);
    toast(connected ? `${def.label} добавлен и подключён` : `${def.label} добавлен в граф`);
  };

  const insertWireNode = (connectionId: string, type: string) => {
    const wire = graph.connections.find((item) => item.id === connectionId);
    const from = wire && graph.nodes.find((node) => node.id === wire.from);
    const to = wire && graph.nodes.find((node) => node.id === wire.to);
    if (!wire || !from || !to || !NODE_MAP[type]) return;
    const node = makeNode(type, (from.x + to.x) / 2, (from.y + to.y) / 2);
    const next = insertIntoWire(graph, connectionId, node);
    if (!next) { toast("Этот узел нельзя вставить в связь"); return; }
    commit(promoteNewLayers(next, [node.id]));
    recordWireInsertion(type);
    setSelectedIds([node.id]);
    setInspectId(node.id);
    setInspectorVisible(true);
    toast(`${NODE_MAP[type].label} вставлен в связь`);
  };

  const setConnectionProperty = (id: string, property: string) => {
    const connection = graph.connections.find((item) => item.id === id);
    if (!connection) return;
    if (property === connection.property || !availableConnectionProps(graph, connection).some((prop) => prop.name === property)) return;
    commit({ ...graph, connections: graph.connections.map((item) => (item.id === id ? { ...item, property } : item)) });
    const to = graph.nodes.find((node) => node.id === connection.to);
    const targetLabel = to?.type === "Blend" ? blendInputLabel(property) ?? property : property;
    toast(`Связь управляет: ${targetLabel}`);
  };

  const reorderBlendInputs = (nodeId: string, orderedConnectionIds: string[]) => {
    const slotById = new Map(orderedConnectionIds.map((id, index) => [id, blendInputName(index + 1)]));
    commit({
      ...graph,
      connections: graph.connections.map((item) =>
        item.to === nodeId && slotById.has(item.id)
          ? { ...item, property: slotById.get(item.id)! }
          : item,
      ),
    });
  };

  const setConnectionChannel = (id: string, channel: string) => {
    const connection = graph.connections.find((item) => item.id === id);
    const from = connection && graph.nodes.find((node) => node.id === connection.from);
    const target = connection && graph.nodes.find((node) => node.id === connection.to);
    const output = from && nodeOutputChannels(from).find((item) => item.id === channel);
    const input = target && findTargetProp(target, connection.property);
    if (!connection || !output || !input || output.type !== input.type || connection.channel === channel) return;
    commit({ ...graph, connections: graph.connections.map((item) => item.id === id ? { ...item, channel } : item) });
  };

  const disconnect = (id: string) => {
    commit({ ...graph, connections: graph.connections.filter((connection) => connection.id !== id) });
  };

  const updateNodeProps = (nodeId: string, patch: Record<string, PropValue>) => {
    commit({
      ...graph,
      nodes: graph.nodes.map((node) => (node.id === nodeId ? { ...node, props: { ...node.props, ...patch } } : node)),
    });
  };

  const updateNodeProp = (nodeId: string, name: string, value: PropValue) => {
    const target = graph.nodes.find((node) => node.id === nodeId);
    const allowed = target?.type === "OSC Hub" && name === "channels" ? new Set(parseOscChannels(value)) : null;
    commit({
      ...graph,
      nodes: graph.nodes.map((node) => {
        if (node.id !== nodeId) return node;
        const props = { ...node.props, [name]: value };
        return { ...node, props };
      }),
      ...(allowed ? {
        connections: graph.connections.filter((connection) => connection.from !== nodeId || !connection.channel || allowed.has(connection.channel)),
      } : {}),
    });
  };

  const toggleBypass = (nodeId: string) => {
    commit(toggleNodeBypass(graph, nodeId));
  };

  /** Double-click on a node toggles between the compact circle and the labelled card. */
  const toggleExpand = (nodeId: string) => {
    commit({
      ...graph,
      nodes: graph.nodes.map((node) => (node.id === nodeId ? { ...node, expanded: !node.expanded } : node)),
    });
  };

  const deleteNodes = (ids: string[]) => {
    if (!ids.length) return;
    commit(removeGroupNodes(graph, ids));
    setSelectedIds((current) => current.filter((id) => !ids.includes(id)));
    if (inspectId && ids.includes(inspectId)) setInspectId(null);
    if (pendingLink && ids.includes(pendingLink.from)) setPending(null);
    if (activeLayerId && ids.includes(activeLayerId)) setActiveLayerId(null);
    toast(ids.length === 1 ? "Узел удалён" : `Удалено узлов: ${ids.length}`);
  };

  const duplicateNode = (nodeId: string) => {
    const node = graph.nodes.find((item) => item.id === nodeId);
    if (!node) return;
    const copy = makeNode(node.type, node.x + 34, node.y + 34);
    copy.shape = node.shape;
    copy.icon = node.icon;
    copy.fill = node.fill;
    copy.size = node.size;
    copy.props = { ...node.props };
    commit(promoteNewLayers({ ...graph, nodes: [...graph.nodes, copy] }, [copy.id]));
    setSelectedIds([copy.id]);
    setInspectId(copy.id);
    toast("Узел дублирован");
  };

  const duplicateGroup = (ids: string[]) => {
    const members = graph.nodes.filter((node) => ids.includes(node.id));
    if (!members.length) return;
    // Account for labels in screen pixels, including any zoom-out needed to fit both areas.
    const top = Math.min(...members.map((node) => node.y - nodeBox(node).h / 2)) - 28 - 32;
    const frameLeft = Math.min(...members.map((node) => node.x - nodeBox(node).w / 2)) - 28;
    const frameRight = Math.max(...members.map((node) => node.x + nodeBox(node).w / 2)) + 28;
    let scale = view.scale, dy = 0, fits = true;
    for (let i = 0; i < 12; i++) {
      const bottom = Math.max(...members.map((node) => {
        const bodyBottom = node.y + nodeBox(node).h / 2;
        const connected = new Set(graph.connections.filter((wire) => wire.to === node.id).map((wire) => wire.property));
        const ports = (NODE_MAP[node.type]?.props ?? []).filter((prop) => prop.type === "number" && connected.has(prop.name)).length
          + (node.type === "Blend" ? blendVisibleInputDefs(graph.connections, node.id).length : 0);
        return Math.max(bodyBottom + 28, bodyBottom + (ports * 20 + 26) / nodeAnnotationScale(node, scale) + 7);
      }));
      dy = bottom - top + 16;
      const left = Math.min(frameLeft - 8, ...members.map((node) => node.x - ((NODE_MAP[node.type]?.label.length ?? 12) * 8 + 16) / (2 * nodeAnnotationScale(node, scale))));
      const right = Math.max(frameRight + 8, frameLeft + 260, ...members.map((node) => node.x + ((NODE_MAP[node.type]?.label.length ?? 12) * 8 + 16) / (2 * nodeAnnotationScale(node, scale))));
      const result = fitContent({ left, right, top, bottom: bottom + dy }, true);
      fits = result.fits;
      if (result.view.scale >= scale) break;
      scale = result.view.scale;
    }
    const map = new Map<string, string>();
    const copies = members.map((node) => {
      const id = makeNode(node.type, node.x, node.y + dy).id;
      map.set(node.id, id);
      return { ...node, id, y: node.y + dy, props: { ...node.props } };
    });
    for (const copy of copies) {
      if (copy.type === "Audio Analysis" && typeof copy.props._audioSource === "string" && map.has(copy.props._audioSource)) copy.props._audioSource = map.get(copy.props._audioSource)!;
    }
    const wires = graph.connections.filter((wire) => map.has(wire.from) && map.has(wire.to)).map((wire) => ({
      ...wire, id: `c-${map.get(wire.from)}-${map.get(wire.to)}-${wire.id}`, from: map.get(wire.from)!, to: map.get(wire.to)!,
    }));
    commit(promoteNewLayers({ ...graph, nodes: [...graph.nodes, ...copies], connections: [...graph.connections, ...wires] }, copies.map((node) => node.id)));
    setSelectedIds(copies.map((node) => node.id));
    if (!inspectorPinned) setInspectId(null);
    toast(fits ? `Дублировано узлов: ${copies.length}` : "Области не помещаются целиком в доступной области при минимальном масштабе 25%");
  };

  const copySelection = () => {
    const nodes = graph.nodes.filter((node) => selectedIds.includes(node.id));
    if (!nodes.length) return;
    const ids = new Set(nodes.map((node) => node.id));
    clipboard.current = {
      nodes: nodes.map((node) => ({ ...node, props: { ...node.props } })),
      connections: graph.connections.filter((connection) => ids.has(connection.from) && ids.has(connection.to)),
    };
    toast(`Скопировано узлов: ${nodes.length}`);
  };

  const pasteSelection = () => {
    if (!clipboard.current.nodes.length) {
      toast("Буфер обмена пуст");
      return;
    }
    const idMap = new Map<string, string>();
    const nodes = clipboard.current.nodes.map((node) => {
      const copy = { ...node, id: makeNode(node.type, node.x + 38, node.y + 38).id, x: node.x + 38, y: node.y + 38, props: { ...node.props } };
      idMap.set(node.id, copy.id);
      return copy;
    });
    for (const node of nodes) {
      if (node.type === "Audio Analysis" && typeof node.props._audioSource === "string" && idMap.has(node.props._audioSource)) node.props._audioSource = idMap.get(node.props._audioSource)!;
    }
    const connections = clipboard.current.connections.map((connection) => ({
      ...connection,
      id: `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      from: idMap.get(connection.from) ?? connection.from,
      to: idMap.get(connection.to) ?? connection.to,
    }));
    commit(promoteNewLayers({ ...graph, nodes: [...graph.nodes, ...nodes], connections: [...graph.connections, ...connections] }, nodes.map((node) => node.id)));
    setSelectedIds(nodes.map((node) => node.id));
    toast("Вставлено из буфера");
  };

  const openPinnedLibrary = () => {
    setLibraryAnchor(null);
    setReplaceNodeId(null);
    setPending(null);
    setLibraryOpen(true);
    setLibraryFocus((value) => value + 1);
  };

  const newProject = () => {
    if (storageProtection && !window.confirm("Изменения текущего графа не сохранены. Создать новый проект без сохранения?")) return;
    const wave = makeNode("Wave", 120, 330);
    wave.props.frequency = 0.4;
    wave.props.amplitude = 120;
    const circle = makeNode("Circle", 300, 250);
    circle.fill = "green";
    circle.icon = "dot";
    circle.props.radius = 70;
    const color = makeNode("Color", 120, 520);
    color.fill = "orange";
    color.icon = "dot";
    const starter: Graph = {
      nodes: [wave, circle, color],
      connections: [
        { id: "c-new-1", from: wave.id, to: circle.id, property: "x", accent: "data" },
        { id: "c-new-2", from: color.id, to: circle.id, property: "color", accent: "data" },
      ],
    };
    let newKey: string | null = null;
    try {
      if (autosave && !storageProtection) window.localStorage.setItem(projectKey, JSON.stringify({ ...snapshot, savedAt: timeNow() }));
      newKey = newProjectKey();
      window.localStorage.setItem(newKey, JSON.stringify({ graph: starter, title: "Untitled project", settings: DEFAULT_RENDER, savedAt: timeNow() }));
      window.localStorage.setItem(ACTIVE_PROJECT_KEY, newKey);
    } catch {
      if (newKey) {
        try { window.localStorage.removeItem(newKey); } catch { /* storage is unavailable */ }
      }
      toast("Не удалось создать проект — хранилище недоступно");
      return;
    }
    setProjectKey(newKey);
    setStorageProtection(null);
    historyDispatch({ type: "load", graph: starter });
    fitGraph(starter, uiPrefs.baseGraphZoom, true);
    setTitle("Untitled project");
    setRenderSettings(DEFAULT_RENDER);
    setSelectedIds([]);
    setInspectId(null);
    setPending(null);
    setModal(null);
    setLibraryOpen(false);
    toast("New project создан");
  };

  const randomize = () => {
    const generated = randomGraph(makeNode);
    commit(generated);
    fitGraph(generated, uiPrefs.baseGraphZoom);
    setSelectedIds([]);
    setInspectId(null);
    setPending(null);
    setRenderSettings({ ...DEFAULT_RENDER, speed: 0.5 + Math.random() * 1.6 });
    toast("Граф изменён — Ctrl+Z отменит");
  };

  const randomParameters = () => {
    const result = randomizeParameters(graph, selectedIds);
    commit(result.graph);
    toast(result.skipped ? `Параметры изменены; модуляторов положения пропущено: ${result.skipped}` : "Параметры изменены");
  };

  const randomNodes = () => {
    const result = randomizeNodes(graph, selectedIds, makeNode);
    if (!result.replaced) { toast("Нет подходящих узлов для замены"); return; }
    commit(result.graph);
    toast(`Заменено узлов: ${result.replaced}${result.detached ? ` · несовместимых связей удалено: ${result.detached}` : ""}`);
  };

  const applyTemplate = (template: Template) => {
    setTitle(template.name);
    setRenderSettings(normalizeSettings(template.settings));
    const hasColor = graph.nodes.some((node) => node.type === "Color");
    if (hasColor) {
      commit({
        ...graph,
        nodes: graph.nodes.map((node) => (node.type === "Color" ? { ...node, props: { ...node.props, hue: Math.round(Math.random() * 360) } } : node)),
      });
    }
    setModal(null);
    toast(`Template loaded · ${template.name}`);
  };

  const onSelect = (ids: string[]) => {
    const chain = layerChains.find((item) => item.id === activeLayerId);
    if (!chain || ids.length !== chain.nodes.length || !ids.every((id) => chain.nodes.includes(id))) setActiveLayerId(null);
    setSelectedIds(ids);
    if (!ids.length && !inspectorPinned) setInspectId(null);
  };

  const openProperties = (id: string) => {
    setInspectId(id);
    setInspectorVisible(true);
    setSelectedIds((current) => (current.includes(id) ? current : [id]));
  };

  const openSelectedParams = () => {
    const id = selectedIds[selectedIds.length - 1] ?? inspectId ?? null;
    if (!id) {
      toast("Сначала выделите узел на поле");
      return;
    }
    openProperties(id);
  };

  const startOutputRecording = () => {
    setRecordSignal((value) => value + 1);
    setModal(null);
  };

  const layerChains = useMemo(() => buildLayerChains(graph), [graph]);
  const activeLayer = layerChains.find((chain) => chain.id === activeLayerId) ?? null;

  const selectLayer = (id: string) => {
    const chain = layerChains.find((item) => item.id === id);
    if (!chain) return;
    setActiveLayerId(id);
    setSelectedIds(chain.nodes);
    setInspectId(null);
  };

  const showLayerFeedback = (id: string, order = layerChains.map((chain) => chain.id), patch: Record<string, PropValue> = {}) => {
    const chain = layerChains.find((item) => item.id === id);
    if (!chain) return;
    const visible = typeof patch._layerVisible === "boolean" ? patch._layerVisible : chain.visible;
    setLayerFeedback({ label: chain.label, detail: `${order.indexOf(id) + 1}/${order.length} · ${patch._layerBlend ?? chain.blend} · ${patch._layerOpacity ?? chain.opacity}%${visible ? "" : " · скрыт"}` });
  };

  const updateLayer = (id: string, patch: Record<string, PropValue>) => {
    selectLayer(id);
    updateNodeProps(id, patch);
    showLayerFeedback(id, undefined, patch);
  };

  const previewLayerOrder = (ids: string[] | null, activeId: string) => {
    setLayerPreviewOrder(ids);
    if (ids) showLayerFeedback(activeId, ids);
  };

  const reorderLayers = (ids: string[], activeId: string) => {
    commit(reorderLayerGraph(graph, ids));
    setLayerPreviewOrder(null);
    selectLayer(activeId);
    showLayerFeedback(activeId, ids);
  };

  const deleteLayer = (id: string) => {
    if (activeLayerId === id) setActiveLayerId(null);
    deleteNodes([id]);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.tagName === "SELECT" || target?.isContentEditable;
      if (event.key === "Escape") {
        if (replaceNodeId) { setReplaceNodeId(null); setLibraryOpen(false); return; }
        if (presenting) {
          setPresenting(false);
          return;
        }
        if (layersOpen) {
          setLayersOpen(false);
          return;
        }
        if (modal || inspectId) {
          setModal(null);
          if (inspectorPinned) setInspectorVisible(false); else setInspectId(null);
          return;
        }
        if (pendingLink) {
          setPending(null);
          return;
        }
        if (libraryOpen) setLibraryOpen(false);
        return;
      }
      const modifier = event.metaKey || event.ctrlKey;
      if (modifier && event.key.toLowerCase() === "s") {
        event.preventDefault();
        saveProject();
        return;
      }
      if (modal || presenting) return;
      if (modifier && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (!recording) historyDispatch({ type: event.shiftKey ? "redo" : "undo" });
        return;
      }
      if (modifier && event.key.toLowerCase() === "y") {
        event.preventDefault();
        if (!recording) historyDispatch({ type: "redo" });
        return;
      }
      if (typing && !(event.key === "Tab" && libraryAnchor && target?.closest("[data-node-library]"))) return;
      if (event.key === "Tab" && !modifier) {
        event.preventDefault();
        openPinnedLibrary();
        return;
      }
      if (modifier && event.key.toLowerCase() === "e") {
        event.preventDefault();
        randomize();
        return;
      }
      if (modifier && event.key.toLowerCase() === "o") {
        event.preventDefault();
        setModal("dashboard");
        return;
      }
      if (modifier && (event.code === "KeyX" || event.key.toLowerCase() === "x")) {
        event.preventDefault();
        copySelection();
        if (selectedIds.length) deleteNodes(selectedIds);
        return;
      }
      if (modifier && (event.code === "KeyC" || event.key.toLowerCase() === "c")) {
        event.preventDefault();
        copySelection();
        return;
      }
      if (modifier && (event.code === "KeyV" || event.key.toLowerCase() === "v")) {
        event.preventDefault();
        pasteSelection();
        return;
      }
      if (event.key === "Backspace" || event.key === "Delete") {
        if (selectedIds.length) {
          event.preventDefault();
          deleteNodes(selectedIds);
        }
        return;
      }
      if (event.key === "g" || event.key === "G") {
        setSnap((value) => {
          toast(value ? "Snap to grid выключена" : "Snap to grid включена");
          return !value;
        });
        return;
      }
      if (event.key === "h" || event.key === "H") {
        fitView();
        return;
      }
      if (event.key === "+" || event.key === "=") {
        zoomBy(1);
        return;
      }
      if (event.key === "-") {
        zoomBy(-1);
        return;
      }
      if ((event.key === "i" || event.key === "I") && selectedIds[0]) {
        setInspectId(selectedIds[0]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  useEffect(() => {
    if (!replaceNodeId) return;
    const cancel = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest("[data-node-library], [data-replace-node]")) {
        setReplaceNodeId(null);
        setLibraryOpen(false);
      }
    };
    document.addEventListener("pointerdown", cancel, true);
    return () => document.removeEventListener("pointerdown", cancel, true);
  }, [replaceNodeId]);

  const inspected = inspectId ? graph.nodes.find((node) => node.id === inspectId) ?? null : null;
  const connectedInputs = useMemo(() => {
    if (!inspected) return [];
    return graph.connections
      .filter((connection) => connection.to === inspected.id)
      .map((connection) => {
        const from = graph.nodes.find((node) => node.id === connection.from);
        const channels = from ? nodeOutputChannels(from, oscStore.entries) : [];
        return {
          property: connection.property,
          connectionId: connection.id,
          fromLabel: from ? NODE_MAP[from.type]?.label ?? from.type : "node",
          channelLabel: channels.find((channel) => channel.id === (connection.channel ?? channels[0]?.id))?.label,
          previousChannel: adjacentOutputChannel(graph, connection, -1),
          nextChannel: adjacentOutputChannel(graph, connection, 1),
          previous: adjacentConnectionProperty(graph, connection, -1),
          next: adjacentConnectionProperty(graph, connection, 1),
        };
      });
  }, [graph.connections, graph.nodes, inspected]);

  const [propertiesRect, setPropertiesRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const updatePropertiesRect = useCallback((rect: { left: number; top: number; width: number; height: number } | null) => {
    setPropertiesRect((previous) => previous && rect && previous.left === rect.left && previous.top === rect.top && previous.width === rect.width && previous.height === rect.height ? previous : rect);
  }, []);

  const canvasRect = typeof document !== "undefined" ? document.querySelector<HTMLElement>("[data-graph-canvas]")?.getBoundingClientRect() : undefined;
  const canvasLeft = canvasRect?.left ?? 0;
  const canvasTop = canvasRect?.top ?? 0;
  const inspectedPosition = inspected
    ? { x: canvasLeft + inspected.x * view.scale + view.x, y: canvasTop + inspected.y * view.scale + view.y }
    : { x: 0, y: 0 };
  const renderVisible = hasRenderableOutput(graph) || Boolean(
    (graph.groupBypasses?.length || graph.nodes.some((node) => node.bypassed && node.bypassBeforeGroup === false))
    && graph.nodes.some((node) => NODE_MAP[node.type]?.family === "sources" && NODE_MAP[node.type]?.outputs === "figure")
  );

  const libraryElement = libraryOpen && !pendingLink && (
    <NodeLibrary
      open={libraryOpen}
      docked={libraryDocked}
      onToggleDocked={() => setLibraryDocked((value) => !value)}
      onClose={() => {
        setLibraryOpen(false);
        setReplaceNodeId(null);
        setPending(null);
      }}
      onAdd={(type) => addNode(type)}
      onPinMode={libraryAnchor ? openPinnedLibrary : undefined}
      focusSignal={libraryFocus}
      replacementMode={Boolean(replaceNodeId)}
      replacementSource={replaceNodeId ? NODE_MAP[graph.nodes.find((node) => node.id === replaceNodeId)?.type ?? ""] : undefined}
    />
  );

  const propertiesElement = inspected && inspectorVisible && (
    <PropertiesPanel
      node={inspected}
      audioSources={graph.nodes.filter((item) => item.type === "Audio")}
      position={inspectedPosition}
      connectedInputs={connectedInputs}
      onClose={() => { if (inspectorPinned) setInspectorVisible(false); else setInspectId(null); }}
      onUpdate={updateNodeProp}
      onUpdateMany={updateNodeProps}
      onDelete={(id) => deleteNodes([id])}
      onDisconnect={disconnect}
      onAttachMedia={attachMedia}
      onDetachMedia={detachMedia}
      mediaStatus={typeof inspected.props.src === "string" ? mediaStatuses[inspected.props.src] : undefined}
      pinned={inspectorPinned}
      onTogglePin={() => setInspectorPinned((value) => !value)}
      onSwitchConnection={setConnectionProperty}
      onSwitchChannel={setConnectionChannel}
      onReorderBlendInputs={reorderBlendInputs}
      onPanelRect={updatePropertiesRect}
    />
  );

  return (
    <div className="relative flex h-full w-full overflow-hidden bg-[#08090a] text-white" data-app>
      <input ref={importInputRef} type="file" accept=".nod,.json,application/json" onChange={onImportFile} data-project-import hidden />
      {libraryDocked && libraryElement}
      <div className="relative min-w-0 flex-1 overflow-hidden" data-workspace-center>
      <GraphEditor
        graph={graph}
        view={view}
        onViewChange={setView}
        onFitView={fitView}
        selectedIds={selectedIds}
        onSelect={onSelect}
        onCreateFrame={(ids) => {
          const frameId = `frame-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
          const base = adoptSelectionBypass(graph, ids, frameId);
          commit({ ...base, frames: [...(base.frames ?? []), { id: frameId, label: "Рамка", nodeIds: [...ids] }] });
        }}
        onRenameFrame={(id, label) => commit({ ...graph, frames: (graph.frames ?? []).map((frame) => frame.id === id ? { ...frame, label } : frame) })}
        onDeleteFrame={(id) => commit({ ...forgetGroupBypass(graph, frameBypassKey(id)), frames: (graph.frames ?? []).filter((frame) => frame.id !== id) })}
        onToggleGroup={(ids, frameId) => commit(toggleGroupBypass(graph, frameId ? frameBypassKey(frameId) : selectionBypassKey(ids), ids))}
        onDeleteGroup={deleteNodes}
        onMoveNodes={(ids, dx, dy) => {
          commit({
            ...graph,
            nodes: graph.nodes.map((node) => (ids.includes(node.id) ? { ...node, x: Math.round(node.x + dx), y: Math.round(node.y + dy) } : node)),
          });
        }}
        onAddConnection={addConnection}
        onSetConnectionProperty={setConnectionProperty}
        onSetConnectionChannel={setConnectionChannel}
        onDisconnect={disconnect}
        onInsertWireNode={insertWireNode}
        onOpenProperties={openProperties}
        onToggleBypass={toggleBypass}
        onToggleExpand={toggleExpand}
        onDuplicate={duplicateNode}
        onDuplicateGroup={duplicateGroup}
        onReplace={(id) => { setPending(null); setLibraryAnchor(null); setReplaceNodeId(id); setLibraryOpen(true); setLibraryFocus((value) => value + 1); }}
        onOpenLibraryAt={(world) => {
          setPendingLink(null);
          setReplaceNodeId(null);
          setLibraryAnchor(world);
          setLibraryOpen(true);
          setLibraryFocus((value) => value + 1);
        }}
        onRequestLibrary={(fromId, point) => setPending({ from: fromId, point, direction: "modify" })}
        pendingLink={pendingLink}
        onPendingLinkChange={setPending}
        snap={snap}
        editorBackground={uiPrefs.background}
        editorBgImage={uiPrefs.bgImage}
        propertiesRect={propertiesRect}
        selectionLabel={activeLayer ? `${activeLayer.label} · ${activeLayer.blend} · ${activeLayer.opacity}%` : null}
        onToast={toast}
      />

      <RenderView
        graph={renderGraph}
        previewFrame={uiPrefs.previewFrame}
        onPreviewFrameChange={(previewFrame) => setUiPrefs((prefs) => ({ ...prefs, previewFrame }))}
        visible={renderVisible}
        inspectionActive={Boolean((inspected && inspectorVisible) || graph.nodes.some((node) => node.expanded || NODE_MAP[node.type]?.outputs === "color"))}
        settings={renderSettings}
        onSettingsChange={setRenderSettings}
        targetFps={targetFps}
        playing={playing}
        onTogglePlay={() => { if (!playing && graph.nodes.some((node) => isAudioNodeType(node.type) && isLocalMedia(node.props.src))) unlockFileAudio(); setPlaying((value) => !value); }}
        title={title}
        renderRef={renderRef}
        onSnapshot={saveStill}
        onToast={toast}
        presenting={presenting}
        onTogglePresenting={setPresenting}
        layerFeedback={layerFeedback}
        recordSignal={recordSignal}
        onRecordingChange={setRecording}
      />

      {!renderVisible && !presenting && (
        <div className="pointer-events-none absolute left-1/2 top-[46%] z-10 -translate-x-1/2 text-center">
          <p className="font-mono text-[11px] tracking-[0.16em] text-white/35">ПРЕВЬЮ СКРЫТО</p>
          <p className="mt-1 text-[12px] text-white/50">Добавьте узел-источник (Tab) — превью показывает только то, что рисует граф.</p>
        </div>
      )}

      {inspectorPinned && !inspectorVisible && inspected && (
        <button type="button" onClick={() => setInspectorVisible(true)} className="absolute right-0 top-24 z-30 rounded-l-md border border-white/20 bg-[#141716] p-2 text-white/75" aria-label="Открыть инспектор">Инспектор</button>
      )}

      <button
        type="button"
        onClick={() => setModal("feedback")}
        className="absolute bottom-1 left-4 z-30 font-mono text-[10px] tracking-[0.06em] text-white/25 transition hover:text-white/70"
      >
        Есть отзыв?_
      </button>
      </div>
      {inspectorPinned && propertiesElement}

      <TopBar
        title={title}
        onTitleChange={setTitle}
        playing={playing}
        onTogglePlay={() => { if (!playing && graph.nodes.some((node) => isAudioNodeType(node.type) && isLocalMedia(node.props.src))) unlockFileAudio(); setPlaying((value) => !value); }}
        layerCount={layerChains.length}
        onLayers={() => setLayersOpen((value) => !value)}
        layersOpen={layersOpen}
        onNodeParams={openSelectedParams}
        paramsOpen={Boolean(inspectId)}
        activePanel={modal}
        layersPanel={
          <LayersPanel
            chains={layerChains}
            activeId={activeLayerId}
            onSelect={selectLayer}
            onPreviewOrder={previewLayerOrder}
            onReorder={reorderLayers}
            onUpdate={updateLayer}
            onDelete={deleteLayer}
            onAdd={() => {
              setLayersOpen(false);
              setLibraryOpen(true);
              setLibraryFocus((value) => value + 1);
            }}
            onClose={() => setLayersOpen(false)}
          />
        }
        onShare={() => setModal("share")}
        targetFps={targetFps}
        onTargetFps={setTargetFps}
        onLearn={() => setModal("learn")}
        onExport={() => setModal("export")}
        onAuth={(mode) => {
          setAuthMode(mode);
          setModal("auth");
        }}
        user={user}
        onLogout={() => {
          setUser(null);
          toast("Вы вышли из аккаунта");
        }}
        onDashboard={() => setModal("dashboard")}
        onSave={() => saveProject()}
        onSaveAs={() => saveProject(true)}
        onNew={newProject}
        onImport={importProject}
        onExportProject={downloadProject}
        onRandomize={randomize}
        onRandomParameters={randomParameters}
        onRandomNodes={randomNodes}
        onUndo={() => { if (!recording) historyDispatch({ type: "undo" }); }}
        onRedo={() => { if (!recording) historyDispatch({ type: "redo" }); }}
        canUndo={!recording && history.past.length > 0}
        canRedo={!recording && history.future.length > 0}
        pinnedActions={uiPrefs.pinnedActions}
        onTogglePin={(id) => setUiPrefs((prefs) => ({ ...prefs, pinnedActions: prefs.pinnedActions.includes(id)
          ? prefs.pinnedActions.filter((pinned) => pinned !== id) : [...prefs.pinnedActions, id] }))}
        snap={snap}
        onToggleSnap={() => {
          setSnap((value) => !value);
          toast(snap ? "Snap to grid выключена" : "Snap to grid включена");
        }}
        onHomeView={fitView}
        onLibrary={openPinnedLibrary}
        onSettings={() => setModal("settings")}
        onShortcuts={() => setModal("shortcuts")}
        onAudio={() => setModal("audio")}
        onMidi={() => setModal("midi")}
        onOsc={() => setModal("osc")}
        autosave={autosave}
        onToggleAutosave={() => {
          setAutosave((value) => !value);
          toast(autosave ? "Autosave выключено" : "Autosave включено");
        }}
        onToast={toast}
      />

      {!libraryDocked && libraryElement}

      {pendingLink && (() => {
        const fromNode = graph.nodes.find((node) => node.id === pendingLink.from);
        if (!fromNode) return null;
        const anchor = {
          x: canvasLeft + pendingLink.point.x * view.scale + view.x + 24,
          y: canvasTop + pendingLink.point.y * view.scale + view.y + 24,
        };
        return <AvailableNodes fromNode={fromNode} graph={graph} direction={pendingLink.direction ?? "output"} anchor={anchor} onClose={() => setPending(null)} onAdd={(type) => addNode(type)} />;
      })()}

      {!inspectorPinned && propertiesElement}

      <DocsModal open={modal === "learn"} onClose={() => setModal(null)} />
      <ShortcutsModal open={modal === "shortcuts"} onClose={() => setModal(null)} />
      <SettingsModal
        open={modal === "settings"}
        onClose={() => setModal(null)}
        snap={snap}
        onToggleSnap={() => setSnap((value) => !value)}
        autosave={autosave}
        onToggleAutosave={() => setAutosave((value) => !value)}
        targetFps={targetFps}
        onTargetFps={(fps) => {
          setTargetFps(fps);
          toast(`Target framerate: ${fps}`);
        }}
        transparency={renderSettings.transparency}
        onToggleTransparency={() => {
          setRenderSettings((value) => ({ ...value, transparency: !value.transparency }));
          toast(renderSettings.transparency ? "Прозрачный фон выключен" : "Прозрачный фон включён");
        }}
        prefs={uiPrefs}
        onPrefs={setUiPrefs}
        user={user}
        onLogout={() => setUser(null)}
        onToast={toast}
      />
      <ExportModal
        open={modal === "export"}
        onClose={() => setModal(null)}
        onSnapshot={saveStill}
        onExportProject={downloadProject}
        onStartRecording={startOutputRecording}
        onToast={toast}
        title={title}
      />
      <ShareModal open={modal === "share"} onClose={() => setModal(null)} onPresent={() => setPresenting(true)} onToast={toast} />
      <AuthModal
        open={modal === "auth"}
        mode={authMode}
        onModeChange={setAuthMode}
        onClose={() => setModal(null)}
        onSubmit={(nextUser) => {
          setUser(nextUser);
          setModal(null);
          toast(`Добро пожаловать, ${nextUser.name.split(" ")[0]} — вы вошли локально`);
        }}
      />
      <DashboardModal
        open={modal === "dashboard"}
        onClose={() => setModal(null)}
        onOpenTemplate={applyTemplate}
        onNewProject={newProject}
        projectName={title}
        savedAt={savedAt}
        user={user}
        savedProjects={modal === "dashboard" ? listStoredProjects() : []}
        activeProjectKey={projectKey}
        onOpenProject={openStoredProject}
      />
      <FeedbackModal open={modal === "feedback"} onClose={() => setModal(null)} onToast={toast} />
      <AudioModal open={modal === "audio"} onClose={() => setModal(null)} onToast={toast} />
      <OscModal open={modal === "osc"} onClose={() => setModal(null)} onToast={toast} />
      <MidiModal open={modal === "midi"} onClose={() => setModal(null)} onToast={toast} />

      {storageProtection && (
        <div
          role="alert"
          className="fixed bottom-32 left-1/2 z-[109] w-[min(520px,calc(100vw-2rem))] -translate-x-1/2 rounded-xl border border-amber-300/30 bg-[#211c12]/95 p-3 text-[12px] text-white/90 shadow-xl backdrop-blur sm:bottom-20"
        >
          <p className="font-medium">
            {storageProtection.kind === "recovered"
              ? `Пропущено ${storageProtection.skipped} повреждённых элементов`
              : "Сохранённый проект повреждён и не может быть прочитан"}
          </p>
          <p className="mt-1 text-white/70">
            Исходные данные не перезаписаны. Автосохранение приостановлено; сохраните копию{storageProtection.kind === "recovered" ? " или подтвердите сохранение восстановленного проекта" : " или создайте новый проект"}.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => saveProject(true)} className="rounded-md border border-white/20 px-2 py-1 hover:bg-white/10">Сохранить копию</button>
            {storageProtection.kind === "recovered" && (
              <button type="button" onClick={() => saveProject()} className="rounded-md border border-amber-300/40 px-2 py-1 hover:bg-white/10">Сохранить восстановленный проект</button>
            )}
          </div>
        </div>
      )}

      {toastState && (
        <div
          key={toastState.id}
          className="toast-in fixed bottom-20 left-1/2 z-[110] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-lg border border-white/12 bg-[#151918]/95 py-2 pl-2.5 pr-3.5 shadow-[0_20px_50px_-12px_rgba(0,0,0,.9)] backdrop-blur sm:bottom-6"
          role="status"
        >
          <span className="grid h-5 w-5 place-items-center rounded-full border border-[var(--accent)]/30 bg-[var(--accent)]/[0.12]">
            <Icon name="check" size={10} className="text-[var(--accent)]" />
          </span>
          <span className="min-w-0 break-words text-[12px] text-white/80">{toastState.message}</span>
        </div>
      )}
    </div>
  );
}
