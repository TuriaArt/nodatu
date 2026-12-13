import { describe, expect, it } from "vitest";
import { defaultProps, NODE_MAP } from "./nodes";
import { randomizeNodes, randomizeParameters } from "./randomizeSelection";
import type { Graph, GraphNode } from "./types";

const node = (id: string, type: string): GraphNode => ({ id, type, x: 10, y: 20, shape: NODE_MAP[type].shape, props: defaultProps(type) });
const make = (type: string, x: number, y: number): GraphNode => ({ ...node('fresh', type), x, y });
const graph = (): Graph => ({ nodes: [node('circle', 'Circle'), node('cube', 'Cube'), node('effect', 'Bloom'), node('wave', 'Wave'), node('other', 'Square')], connections: [{ id: 'out', from: 'circle', to: 'effect', property: 'input' }, { id: 'spatial', from: 'wave', to: 'circle', property: 'x' }], frames: [{ id: 'frame', label: 'Рамка', nodeIds: ['circle', 'effect'] }] });

describe('selection randomization', () => {
  it('randomizes only selected node parameters, leaving positions, connections and types untouched', () => {
    const original = graph(); original.nodes[0].props.x = 123; original.nodes[0].props.rot = 45;
    const result = randomizeParameters(original, ['circle'], () => 0).graph;
    expect(result.nodes[0].type).toBe('Circle');
    expect(result.nodes[0].props).toMatchObject({ x: 123, rot: 45 });
    expect(result.nodes[0].props.radius).not.toBe(original.nodes[0].props.radius);
    expect(result.nodes[0].props.color).not.toBe(original.nodes[0].props.color);
    expect(result.nodes.slice(1)).toEqual(original.nodes.slice(1));
    expect(result.connections).toEqual(original.connections);
  });
  it('uses all nodes with empty selection and protects indirect spatial modulators', () => {
    const original = graph(); original.nodes.push(node('counter', 'Counter'));
    original.connections.push({ id: 'upstream', from: 'counter', to: 'wave', property: 'frequency' });
    const result = randomizeParameters(original, [], () => 0);
    expect(result.skipped).toBe(2);
    expect(result.graph.nodes.find(n => n.id === 'counter')).toEqual(original.nodes.find(n => n.id === 'counter'));
    expect(result.graph.nodes.find(n => n.id === 'wave')).toEqual(original.nodes.find(n => n.id === 'wave'));
    expect(result.graph.nodes.find(n => n.id === 'cube')!.props.size).not.toBe(original.nodes.find(n => n.id === 'cube')!.props.size);
  });
  it('randomizes the value of an unconnected Number', () => {
    const n = node('number', 'Number');
    expect(randomizeParameters({ nodes: [n], connections: [] }, ['number'], () => 0).graph.nodes[0].props.value).not.toBe(n.props.value);
  });
  it('changes selected node types within their categories and retains compatible edges and frame membership', () => {
    const original = graph(); original.nodes[0].props.x = 74; original.nodes[0].props.rot = 40;
    const result = randomizeNodes(original, ['circle', 'effect'], make, () => 0);
    expect(result.replaced).toBe(2); expect(result.detached).toBe(0);
    expect(result.graph.nodes[0].type).toBe('Square');
    expect(result.graph.nodes[0].props).toMatchObject({ x: 74, rot: 40 });
    expect(result.graph.nodes[2].type).not.toBe('Bloom');
    expect(result.graph.connections).toEqual(original.connections);
    expect(result.graph.frames).toEqual(original.frames);
    expect(result.graph.nodes[1]).toEqual(original.nodes[1]);
  });
  it('keeps 3D replacements in 3D and drops incompatible named inputs once both endpoints change', () => {
    const original = graph(); original.connections.push({ id: 'radius', from: 'wave', to: 'circle', property: 'radius' });
    const result = randomizeNodes(original, ['circle', 'cube'], make, () => 0);
    expect(result.graph.nodes[1].type).toBe('Pyramid');
    expect(result.graph.connections.some(w => w.id === 'radius')).toBe(false);
    expect(result.detached).toBe(1);
  });
  it('uses all replaceable nodes with no selection and leaves unsupported singletons intact', () => {
    const original = graph(); original.nodes.push(node('image', 'Image'), node('noise', 'Noise'), node('post', 'Post'), node('text', 'Text'));
    const result = randomizeNodes(original, [], make, () => 0);
    expect(result.graph.nodes.find(n => n.id === 'image')?.type).toBe('Video');
    expect(result.graph.nodes.find(n => n.id === 'noise')?.type).toBe('Signal');
    expect(result.graph.nodes.find(n => n.id === 'post')?.type).not.toBe('Post');
    expect(result.graph.nodes.find(n => n.id === 'text')?.type).toBe('Text');
    expect(result.graph.nodes.find(n => n.id === 'circle')?.type).not.toBe('Circle');
    expect(result.graph.nodes.find(n => n.id === 'cube')?.type).not.toBe('Cube');
  });
});
