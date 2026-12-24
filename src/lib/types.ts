export type NodeFamily = "sources" | "streams" | "effects" | "tools";

export type NodeShape = "circle" | "rounded" | "triangle" | "hex" | "diamond";

export type DataType = "number" | "color" | "point" | "figure" | "text" | "boolean";

export type PropValue = number | string | boolean;

export interface PropDef {
  name: string;
  type: DataType;
  default: PropValue;
  min?: number;
  max?: number;
  step?: number;
  sliderMin?: number;
  sliderMax?: number;
  randomMin?: number;
  randomMax?: number;
  randomizable?: boolean;
  unit?: string;
  options?: string[];
  hidden?: boolean;
}

export interface OutputChannelDef { id: string; label: string; type: DataType }

export interface NodeDef {
  type: string;
  label: string;
  family: NodeFamily;
  icon: string;
  shape: NodeShape;
  description: string;
  outputs: DataType;
  outputChannels?: OutputChannelDef[];
  props: PropDef[];
  accent?: "green" | "purple" | "orange" | "grey" | "white";
  size?: number;
}

export type NodeAccent = "green" | "purple" | "orange" | "grey" | "white" | "none";

export interface GraphNode {
  id: string;
  type: string;
  x: number;
  y: number;
  shape: NodeShape;
  icon?: string;
  size?: number;
  fill?: NodeAccent;
  label?: string;
  bypassed?: boolean;
  /** Per-node saved bypass state from before a group hide; survives frame removal. */
  bypassBeforeGroup?: boolean;
  /** Expanded nodes render as a rounded card with icon + label (double-click toggles). */
  expanded?: boolean;
  props: Record<string, PropValue>;
}

export interface Connection {
  id: string;
  from: string;
  to: string;
  property: string;
  channel?: string;
  accent?: "scene" | "post" | "data";
}

export interface GraphFrame { id: string; label: string; nodeIds: string[] }

export interface GroupBypass { key: string; nodeIds: string[]; restoreIds: string[] }

export interface Graph {
  nodes: GraphNode[];
  connections: Connection[];
  frames?: GraphFrame[];
  groupBypasses?: GroupBypass[];
}

export interface RenderSettings {
  aspectRatio: import("./renderSettings").FrameRatio;
  resolution: import("./renderSettings").FrameResolution;
  displayMode: import("./renderSettings").DisplayMode;
  /** Global time multiplier for every time-based node. */
  speed: number;
  /** When true the render view keeps a transparent background (checkerboard). */
  transparency: boolean;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface ViewState {
  x: number;
  y: number;
  scale: number;
}

export interface Layer {
  id: string;
  name: string;
  kind: string;
  visible: boolean;
  opacity: number;
  blend: string;
  hasOpacity?: boolean;
  hasBlend?: boolean;
}

export type ModalName =
  | "library"
  | "properties"
  | "learn"
  | "export"
  | "layers"
  | "share"
  | "auth"
  | "shortcuts"
  | "settings"
  | "dashboard"
  | "feedback"
  | "performance"
  | "audio"
  | "midi"
  | "osc"
  | null;
