import { describe, expect, it } from "vitest";
import { defaultProps, NODE_DEFS, NODE_MAP } from "./nodes";
import { rotationLabel } from "./propertyLabels";

describe("figure defaults and layer ordering", () => {
  it("puts layer order only in layer settings", () => {
    for (const node of NODE_DEFS) expect(node.props.some((prop) => prop.name === "zindex"), node.type).toBe(false);
  });
  it("uses zero rotation on 3D figures except a camera-facing plane", () => {
    for (const type of ["Cube", "Pyramid", "Sphere", "Plane"]) {
      const props = defaultProps(type);
      expect([props.x, props.y, props.z]).toEqual([0, 0, 0]);
      expect([props.rotX, props.rotY, props.rotZ]).toEqual([type === "Plane" ? 90 : 0, 0, 0]);
      expect(props.fov).toBe(60);
    }
  });
  it("provides independent fill and stroke defaults only for 2D shapes", () => {
    for (const type of ["Circle", "Square", "Triangle", "Polygon"]) {
      expect(defaultProps(type)).toMatchObject({ color: "#a3f0b0", fillOpacity: 100, strokeColor: "#ffffff", strokeOpacity: 100, strokeWidth: 0, opacity: 100 });
      expect(NODE_MAP[type].props.find((prop) => prop.name === "strokeWidth")).toMatchObject({ min: 0, max: 40, step: 0.5 });
    }
    expect(defaultProps("Triangle")).not.toHaveProperty("outline");
    for (const type of ["Line", "Cube", "Pyramid", "Sphere", "Plane"]) expect(defaultProps(type).strokeWidth).toBe(2);
  });
  it("hides unused depth on 2D shapes and names axes", () => {
    for (const type of ["Circle", "Square", "Triangle", "Polygon", "Line"]) expect(defaultProps(type)).not.toHaveProperty("z");
    expect(rotationLabel("rot", "Circle")).toBe("Вращение");
    expect(["rotX", "rotY", "rotZ"].map((axis) => rotationLabel(axis, "Cube"))).toEqual(["Поворот X", "Поворот Y", "Поворот Z"]);
  });
});
