/** Display rotation axes explicitly for 3D figures. */
export function rotationLabel(name: string, nodeType: string): string | null {
  if (name === "rot") return "Вращение";
  if (["Cube", "Pyramid", "Sphere", "Plane"].includes(nodeType)) {
    return ({ rotX: "Поворот X", rotY: "Поворот Y", rotZ: "Поворот Z" } as Record<string, string>)[name] ?? null;
  }
  return null;
}
