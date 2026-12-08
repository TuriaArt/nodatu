import { useEffect, useMemo, useState } from "react";
import { isLocalMedia, loadMedia } from "../lib/mediaAssets";
import type { Graph } from "../lib/types";

export type MediaStatus = "loading" | "ready" | "missing";

/** Resolve persistent IDs to temporary URLs only for rendering, never in the saved graph. */
export function useMediaAssets(graph: Graph): { graph: Graph; statuses: Record<string, MediaStatus> } {
  const [assets, setAssets] = useState<Record<string, { url: string; status: MediaStatus }>>({});
  const ids = JSON.stringify([...new Set(graph.nodes
    .filter((node) => node.type === "Image" || node.type === "Video")
    .map((node) => node.props.src)
    .filter(isLocalMedia))].sort());

  useEffect(() => {
    const keys = JSON.parse(ids) as string[];
    let active = true;
    const urls: string[] = [];
    setAssets(Object.fromEntries(keys.map((key) => [key, { url: "", status: "loading" as const }])));
    for (const key of keys) {
      void loadMedia(key).then((blob) => {
        if (!active) return;
        const url = blob ? URL.createObjectURL(blob) : "";
        if (url) urls.push(url);
        setAssets((current) => ({ ...current, [key]: { url, status: blob ? "ready" : "missing" } }));
      }).catch(() => {
        if (active) setAssets((current) => ({ ...current, [key]: { url: "", status: "missing" } }));
      });
    }
    return () => { active = false; urls.forEach((url) => URL.revokeObjectURL(url)); };
  }, [ids]);

  return useMemo(() => ({
    graph: {
      ...graph,
      nodes: graph.nodes.map((node) => isLocalMedia(node.props.src)
        ? { ...node, props: { ...node.props, src: assets[node.props.src]?.url ?? "" } }
        : node),
    },
    statuses: Object.fromEntries(Object.entries(assets).map(([key, value]) => [key, value.status])),
  }), [graph, assets]);
}
