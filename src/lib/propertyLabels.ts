/** Rotation labels reflect existing axes, not a change of the underlying transform. */
export function rotationLabel(name: string, nodeType: string): string | null {
  if (name === "rot") return "Вращение";
  if (["Cube", "Pyramid", "Sphere", "Plane"].includes(nodeType)) {
    return ({ rotX: "Наклон (X)", rotY: "Вращение (Y)", rotZ: "Крен (Z)" } as Record<string, string>)[name] ?? null;
  }
  return null;
}
