import { NODE_MAP, compatibleProps } from "./nodes";
import type { Connection, Graph, GraphNode, NodeDef } from "./types";

export interface WireInsertionOption { def: NodeDef; input: string }

/** Only include inputs which actually affect the output in the evaluator. */
export function wireInsertionOptions(graph: Graph, connection: Connection): WireInsertionOption[] {
  const from = graph.nodes.find((node) => node.id === connection.from);
  const to = graph.nodes.find((node) => node.id === connection.to);
  if (!from || !to) return [];
  const output = NODE_MAP[from.type]?.outputs;
  if (!output || !compatibleProps(from.type, to.type).some((prop) => prop.name === connection.property)) return [];
  let choices: [string, string][] = [];
  if (output === "number") choices = [["Number", "value"], ["Wave", "offset"], ["Counter", "offset"]];
  else if (output === "color") choices = [["Color Adjust", "inputColor"]];
  else if (output === "text") choices = [["Text", "value"]];
  else if (output === "figure") {
    if (connection.property === "instance") {
      // These nodes produce vertices/points the engine can use for instances.
      const geometry = new Set(["Cube", "Pyramid", "Sphere", "Plane", "Grid", "Instancing", "Geometry Transform"]);
      if (geometry.has(from.type)) choices = [["Geometry Transform", "input"]];
    } else if (connection.property === "input") {
      const geometry = new Set(["Cube", "Pyramid", "Sphere", "Plane", "Grid", "Instancing", "Geometry Transform"]);
      if (to.type === "Geometry Transform") {
        // Raster effects do not carry the vertices needed by this node.
        if (geometry.has(from.type)) choices = [["Geometry Transform", "input"]];
      } else if (to.type === "Instancing") {
        // Full-canvas effects are deliberately not repeatable in the engine.
        choices = [["Blend", "input"]];
        if (geometry.has(from.type)) choices.unshift(["Geometry Transform", "input"]);
      } else {
        choices = ["Bloom", "Blur", "Chromatic", "Trail", "Kaleido", "Retro", "Displace", "3D Rotate", "Blend", "Post"].map((type) => [type, "input"]);
        if (NODE_MAP[from.type]?.family === "sources") choices.push(["Instancing", "input"]);
      }
    }
  }
  return choices.flatMap(([type, input]) => {
    const def = NODE_MAP[type];
    return def && def.outputs === output && compatibleProps(from.type, type).some((prop) => prop.name === input) && compatibleProps(type, to.type).some((prop) => prop.name === connection.property)
      ? [{ def, input }] : [];
  });
}

/** One atomic graph edit, preserving the target input, original wire ID and direction. */
export function insertIntoWire(graph: Graph, connectionId: string, node: GraphNode): Graph | null {
  const wire = graph.connections.find((item) => item.id === connectionId);
  if (!wire || graph.nodes.some((item) => item.id === node.id)) return null;
  const option = wireInsertionOptions(graph, wire).find((item) => item.def.type === node.type);
  if (!option) return null;
  let id = `c-${node.id}-input`;
  while (graph.connections.some((item) => item.id === id)) id += "-1";
  const upstream: Connection = { id, from: wire.from, to: node.id, property: option.input, accent: wire.accent };
  const downstream: Connection = { ...wire, from: node.id };
  return { nodes: [...graph.nodes, node], connections: graph.connections.flatMap((item) => item.id === wire.id ? [upstream, downstream] : [item]) };
}
