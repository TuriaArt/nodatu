import { NODE_DEFS, NODE_MAP, compatibleProps } from "./nodes";
import type { Graph, GraphNode, NodeDef } from "./types";

export type SuggestionDirection = "modify" | "output";
export interface NodeSuggestion {
  def: NodeDef;
  property: string;
  flow: "into" | "after";
}

/** The plus sign modifies the selected node; a dangling output wire lists downstream consumers. */
export function nodeSuggestions(node: GraphNode, graph: Graph, direction: SuggestionDirection): NodeSuggestion[] {
  const current = NODE_MAP[node.type];
  if (!current) return [];
  const occupied = new Set(graph.connections.filter((connection) => connection.to === node.id).map((connection) => connection.property));
  const suggestions: NodeSuggestion[] = [];
  for (const def of NODE_DEFS) {
    if (direction === "output") {
      const property = compatibleProps(node.type, def.type)[0];
      if (property) suggestions.push({ def, property: property.name, flow: "after" });
      continue;
    }
    if (def.family === "sources" || def.type === "ISF Effect" || def.type === "Instancing") continue;
    // Streams drive numeric, colour, point or text properties. Never offer an occupied input.
    if (def.family === "streams") {
      const property = compatibleProps(def.type, node.type).find((prop) => !occupied.has(prop.name));
      if (property) suggestions.push({ def, property: property.name, flow: "into" });
      continue;
    }
    // Effects process the figure directly. Field needs a separately authored sampling setup.
    if (current.outputs === "figure" && (def.family === "effects" || def.type === "Post")) {
      const property = def.props.find((prop) => prop.name === "input" && prop.type === "figure");
      if (property) suggestions.push({ def, property: property.name, flow: "after" });
    }
  }
  return suggestions;
}