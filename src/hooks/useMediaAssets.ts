import { isAudioNodeType } from "../lib/audioSnapshot";
import { useEffect, useMemo, useRef, useState } from "react";
import { isLocalMedia, loadMedia } from "../lib/mediaAssets";
import type { Graph } from "../lib/types";

export type MediaStatus = "loading" | "ready" | "missing";
type Asset = { url: string; status: MediaStatus };

/** Resolve persistent IDs to temporary URLs only for rendering, never in the saved graph. */
export function useMediaAssets(graph: Graph): { graph: Graph; statuses: Record<string, MediaStatus> } {
  const [assets, setAssets] = useState<Record<string, Asset>>({});
  const resolved = useRef(new Map<string, Asset>());
  const ids = JSON.stringify([...new Set(graph.nodes
    .filter((node) => node.type === "Image" || node.type === "Video" || isAudioNodeType(node.type))
    .map((node) => node.props.src)
    .filter(isLocalMedia))].sort());

  useEffect(() => {
    const keys = JSON.parse(ids) as string[];
    const wanted = new Set(keys);
    let active = true;
    for (const [key, asset] of resolved.current) {
      if (!wanted.has(key)) {
        if (asset.url) URL.revokeObjectURL(asset.url);
        resolved.current.delete(key);
      }
    }
    setAssets(Object.fromEntries(keys.map((key) => [key, resolved.current.get(key) ?? { url: "", status: "loading" }])));
    for (const key of keys) {
      if (resolved.current.has(key)) continue;
      void loadMedia(key).then((blob) => {
        if (!active) return;
        const result: Asset = { url: blob ? URL.createObjectURL(blob) : "", status: blob ? "ready" : "missing" };
        resolved.current.set(key, result);
        setAssets((current) => ({ ...current, [key]: result }));
      }).catch(() => {
        if (!active) return;
        const result: Asset = { url: "", status: "missing" };
        resolved.current.set(key, result);
        setAssets((current) => ({ ...current, [key]: result }));
      });
    }
    return () => { active = false; };
  }, [ids]);

  useEffect(() => () => {
    for (const asset of resolved.current.values()) if (asset.url) URL.revokeObjectURL(asset.url);
    resolved.current.clear();
  }, []);

  return useMemo(() => ({
    graph: {
      ...graph,
      nodes: graph.nodes.map((node) => isLocalMedia(node.props.src)
        ? { ...node, props: { ...node.props, src: assets[node.props.src]?.url ?? "", ...(isAudioNodeType(node.type) ? { _localAudio: true } : {}) } }
        : node),
    },
    statuses: Object.fromEntries(Object.entries(assets).map(([key, value]) => [key, value.status])),
  }), [graph, assets]);
}
