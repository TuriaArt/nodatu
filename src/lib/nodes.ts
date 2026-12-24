import { applyParamMetadata } from "./paramMetadata";
import { blendCandidateInputDefs, blendInputPropDef, isBlendInputProperty } from "./blendInputs";
import { oscHubChannels } from "./oscChannels";
import type { OscEntry } from "./stores";
import type { Connection, Graph, GraphNode, NodeDef, OutputChannelDef, PropDef } from "./types";

const n = (name: string, def: number, min = -1000, max = 1000, step = 1, unit?: string): PropDef => ({
  name,
  type: "number",
  default: def,
  min,
  max,
  step,
  unit,
});

const pct = (name: string, def: number): PropDef => n(name, def, 0, 100, 1, "%");
const deg = (name: string, def: number): PropDef => n(name, def, -360, 360, 1, "°");
const color = (name = "color", def = "#a3f0b0"): PropDef => ({ name, type: "color", default: def });
const bool = (name: string, def = false): PropDef => ({ name, type: "boolean", default: def });
const select = (name: string, def: string, options: string[]): PropDef => ({
  name,
  type: "text",
  default: def,
  options,
});
const point = (name = "origin"): PropDef => ({ name, type: "point", default: "0, 0" });

const shapeProps = (sizeName: string, sizeDefault: number, extra: PropDef[] = []): PropDef[] => [
  n(sizeName, sizeDefault, 0, 1200, 1, "px"),
  n("x", 0, -2000, 2000, 1, "px"),
  n("y", 0, -2000, 2000, 1, "px"),
  deg("rot", 0),
  color(),
  n("fillOpacity", 100, 0, 100, 1, "%"),
  color("strokeColor", "#ffffff"),
  n("strokeOpacity", 100, 0, 100, 1, "%"),
  n("strokeWidth", 0, 0, 40, 0.5, "px"),
  n("opacity", 100, 0, 100, 1, "%"),
  ...extra,
  { name: "input", type: "figure", default: "", hidden: true },
  { name: "origin", type: "point", default: "0, 0", hidden: true },
  { name: "instance", type: "figure", default: "", hidden: true },
];

export const NODE_DEFS: NodeDef[] = [
  // ---------------------------------------------------------------- STREAMS
  {
    type: "Move",
    label: "Движение",
    family: "streams",
    icon: "move",
    shape: "circle",
    outputs: "point",
    description: "Двигает точку в пространстве со временем — для орбит и дрейфа.",
    props: [n("x", 0, -2000, 2000), n("y", 0, -2000, 2000), n("speed", 1, -10, 10, 0.1), deg("angle", 0)],
    accent: "grey",
  },
  {
    type: "Counter",
    label: "Счётчик",
    family: "streams",
    icon: "counter",
    shape: "circle",
    outputs: "number",
    description: "Постоянно растущее число (замыкается на 360) — для линейного движения и вращения оттенка.",
    props: [n("increment", 1, -100, 100, 0.1), n("speed", 1, 0, 20, 0.1), n("offset", 0, -10000, 10000), bool("wrap", true)],
    accent: "grey",
  },
  {
    type: "Number",
    label: "Число",
    family: "streams",
    icon: "number",
    shape: "circle",
    outputs: "number",
    description: "Статичное число. Подключите к любому числовому свойству для точного контроля.",
    props: [n("value", 1, -10000, 10000, 1)],
    accent: "grey",
  },
  {
    type: "Remap",
    label: "Диапазон",
    family: "streams",
    icon: "sliders",
    shape: "circle",
    outputs: "number",
    description: "Переводит входное число из одного диапазона в другой с кривой, инверсией и сглаживанием.",
    props: [n("input", 0, -10000, 10000, 1), n("inMin", 0, -10000, 10000, 1), n("inMax", 100, -10000, 10000, 1), n("outMin", 0, -10000, 10000, 1), n("outMax", 100, -10000, 10000, 1), n("curve", 1, 0.1, 5, 0.05), bool("invert", false), bool("clamp", true), n("smoothing", 0, 0, 2, 0.01, "с")],
    accent: "grey",
  },
  {
    type: "Multiply",
    label: "Множитель",
    family: "streams",
    icon: "multiply",
    shape: "circle",
    outputs: "number",
    description: "Умножает входящее число на коэффициент и добавляет смещение (вход × множитель + смещение). Удобно вставлять прямо в провод (ПКМ).",
    props: [
      n("input", 0, -10000, 10000, 0.01),
      n("multiplier", 1, -1000000, 1000000, 0.1),
      n("offset", 0, -10000, 10000, 1),
      n("smoothing", 0, 0, 2, 0.01, "с"),
    ],
    accent: "grey",
  },
  {
    type: "Color",
    label: "Цвет",
    family: "streams",
    icon: "color",
    shape: "circle",
    outputs: "color",
    description: "Оттенок, насыщенность и яркость. Управляет цветом любой фигуры.",
    props: [n("hue", 130, 0, 360, 1, "°"), n("luminosity", 62, 0, 100, 1, "%"), n("saturation", 78, 0, 100, 1, "%")],
    accent: "orange",
  },
  {
    type: "Color Adjust",
    label: "Коррекция цвета",
    family: "streams",
    icon: "color",
    shape: "circle",
    outputs: "color",
    description: "Изменяет оттенок, насыщенность и яркость входящего цвета. При нулевых значениях цвет проходит без изменений.",
    props: [
      { name: "inputColor", type: "color", default: "#a3f0b0" },
      deg("hueShift", 0), n("saturationShift", 0, -100, 100), n("lightnessShift", 0, -100, 100),
    ],
    accent: "orange",
  },
  {
    type: "Wave",
    label: "Волна",
    family: "streams",
    icon: "wave",
    shape: "circle",
    outputs: "number",
    description: "Непрерывный поток колеблющихся значений — для плавной циклической анимации.",
    props: [
      select("waveform", "sine", ["sine", "triangle", "square", "sawtooth"]),
      n("frequency", 0.4, 0.01, 20, 0.01, "hz"),
      n("amplitude", 100, 0, 4000, 1, "px"),
      n("offset", 0, -4000, 4000, 1, "px"),
      deg("phase", 0),
    ],
    accent: "grey",
  },
  {
    type: "Point",
    label: "Точка",
    family: "streams",
    icon: "point",
    shape: "circle",
    outputs: "point",
    description: "Координаты и поворот. Используется для выборки поля и смещения начала координат.",
    props: [n("x", 0, -4000, 4000), n("y", 0, -4000, 4000), deg("rot", 0), point()],
    accent: "grey",
  },
  {
    type: "Mouse",
    label: "Мышь",
    family: "streams",
    icon: "cursor",
    shape: "circle",
    outputs: "point",
    description: "Позиция курсора в окне превью как точка.",
    props: [n("x", 0, -4000, 4000), n("y", 0, -4000, 4000), n("smoothing", 20, 0, 100)],
    accent: "grey",
  },
  {
    type: "Audio",
    label: "Аудио",
    family: "streams",
    icon: "audio",
    shape: "circle",
    outputs: "number",
    description: "Анализирует заданный диапазон частот живого входа или локального аудиофайла.",
    props: [select("bandPreset", "custom", ["custom", "subbass", "bass", "mid", "high", "full"]), n("minFrequency", 20, 0, 20000, 1, "hz"), n("maxFrequency", 2000, 0, 20000, 1, "hz"), n("gain", 1, 0, 20, 0.1), n("gate", 0, 0, 100, 1, "%"), n("attack", 0.03, 0, 2, 0.01, "с"), n("release", 0.18, 0, 3, 0.01, "с"), n("outMin", 0, -4000, 4000, 1), n("outMax", 100, -4000, 4000, 1)],
    accent: "grey",
  },
  {
    type: "Audio Analysis", label: "Аудио-анализатор", family: "streams", icon: "activity", shape: "circle", outputs: "number", accent: "grey",
    description: "Раскладывает музыку на 7 каналов (низкие, середина, верха, бочка, снэйр, ритм, громкость) со спектром. Любой канал можно подключить к любому числу.",
    outputChannels: [
      { id: "kick", label: "Бочка", type: "number" }, { id: "snare", label: "Снэйр", type: "number" },
      { id: "low", label: "Низкие", type: "number" }, { id: "mid", label: "Середина", type: "number" },
      { id: "high", label: "Верха", type: "number" }, { id: "rhythm", label: "Ритм", type: "number" },
      { id: "volume", label: "Громкость", type: "number" },
    ],
    props: [n("gain", 1, 0, 3, 0.05), n("smooth", 0.15, 0, 1, 0.01, "с"), n("beatSensitivity", 65, 0, 100, 1, "%"), n("beatDecay", 0.22, 0.05, 1.5, 0.01, "с")],
  },
  {
    type: "MIDI CC",
    label: "MIDI CC",
    family: "streams",
    icon: "midi",
    shape: "circle",
    outputs: "number",
    description: "Значение контроллера MIDI или ручной ползунок, если устройства нет.",
    props: [n("cc", 1, 0, 127, 1), n("channel", 1, 1, 16, 1), n("value", 64, 0, 127), point()],
    accent: "grey",
  },
  {
    type: "OSC",
    label: "OSC",
    family: "streams",
    icon: "activity",
    shape: "circle",
    outputs: "number",
    description: "Принимает число по UDP/OSC (например, из Bitwig Studio на порту 8080) и масштабирует в нужный диапазон.",
    props: [
      { name: "address", type: "text", default: "/tempo" },
      n("argIndex", 0, 0, 15, 1),
      n("inMin", 0, -10000, 10000, 0.01),
      n("inMax", 1, -10000, 10000, 0.01),
      n("outMin", 0, -4000, 4000, 1),
      n("outMax", 100, -4000, 4000, 1),
      n("smooth", 0.05, 0, 1, 0.01, "с"),
      n("fallback", 0, -10000, 10000, 0.1),
      bool("clamp", false),
    ],
    accent: "grey",
  },
  {
    type: "OSC Hub",
    label: "Bitwig / OSC",
    family: "streams",
    icon: "activity",
    shape: "circle",
    outputs: "number",
    description: "Многоканальная карточка выходов из Bitwig Studio и OSC. Добавляйте нужные живые параметры — карточка сама расширится под каждый выход.",
    props: [
      { name: "channels", type: "text", default: "", hidden: true },
      n("smooth", 0, 0, 1, 0.01, "с"),
    ],
    accent: "grey",
  },
  {
    type: "Text",
    label: "Текст",
    family: "streams",
    icon: "text",
    shape: "circle",
    outputs: "text",
    description: "Поток текста. Подключается к текстовым свойствам и подписям.",
    props: [{ name: "value", type: "text", default: "NodaTU" }],
    accent: "grey",
  },

  // ---------------------------------------------------------------- SOURCES
  {
    type: "Circle",
    label: "Круг",
    family: "sources",
    icon: "circle",
    shape: "circle",
    outputs: "figure",
    description: "Рисует круг. Подключите Волну или Число, чтобы анимировать свойства.",
    props: shapeProps("radius", 120, [n("sides", 64, 3, 128)]),
    accent: "green",
    size: 46,
  },
  {
    type: "Square",
    label: "Квадрат",
    family: "sources",
    icon: "square",
    shape: "rounded",
    outputs: "figure",
    description: "Рисует квадрат со скруглением углов. Надёжный строительный блок.",
    props: shapeProps("side", 200, [n("corner", 0, 0, 400)]),
    accent: "green",
    size: 46,
  },
  {
    type: "Triangle",
    label: "Треугольник",
    family: "sources",
    icon: "triangle",
    shape: "triangle",
    outputs: "figure",
    description: "Рисует треугольник с управлением контуром, размером и поворотом.",
    props: shapeProps("side", 180),
    accent: "green",
  },
  {
    type: "Polygon",
    label: "Полигон",
    family: "sources",
    icon: "polygon",
    shape: "circle",
    outputs: "figure",
    description: "Правильный многоугольник с настраиваемым числом сторон.",
    props: shapeProps("radius", 140, [n("sides", 6, 3, 64)]),
    accent: "green",
  },
  {
    type: "Line",
    label: "Линия",
    family: "sources",
    icon: "line",
    shape: "circle",
    outputs: "figure",
    description: "Отрезок заданной длины, положения и поворота.",
    props: [n("length", 240, 0, 4000), n("x", 0, -2000, 2000), n("y", 0, -2000, 2000), deg("rot", 0), color(), n("strokeWidth", 2, 0, 60)],
    accent: "green",
  },
  {
    type: "Grid",
    label: "Сетка",
    family: "sources",
    icon: "grid",
    shape: "circle",
    outputs: "figure",
    description: "Сетка точек для отображения и инстансинга.",
    props: [n("columns", 8, 1, 64), n("rows", 8, 1, 64), n("spacing", 80, 0, 1000), n("x", 0, -4000, 4000), n("y", 0, -4000, 4000), deg("rot", 0), color()],
    accent: "green",
  },
  {
    type: "Particles", label: "Частицы", family: "sources", icon: "particles", shape: "circle", outputs: "figure", accent: "green",
    description: "Движущиеся частицы: из точки или из подключённого изображения. Цвет берётся из изображения; глубина и поворот создают объёмное облако. Не более 2000, CPU/Canvas.",
    props: [n("rate", 60, 0, 1000, 1, "частиц/с"), n("lifetime", 3, .1, 20, .1, "с"), n("speed", 100, 0, 2000, 1, "px/с"), deg("angle", 90), n("spread", 90, 0, 360, 1, "°"), n("gravity", -30, -2000, 2000, 1, "px/с²"), n("drag", 0, 0, 100, 1, "%"), n("turbulence", 0, 0, 1000, 1, "px/с²"), n("fadeOut", 0, 0, 100, 1, "%"), n("radius", 4, 0, 100, .5, "px"), n("x", 0, -4000, 4000, 1, "px"), n("y", 0, -4000, 4000, 1, "px"), color(), n("opacity", 100, 0, 100, 1, "%"), n("seed", 1, 0, 9999), n("imageWidth", 600, 0, 4000, 1, "px"), n("imageDepth", 0, -2000, 2000, 1, "px"), n("imageThickness", 0, 0, 2000, 1, "px"), deg("cloudRotX", 0), deg("cloudRotY", 0), { name: "input", type: "figure", default: "", hidden: true }],
  },
  {
    type: "Image",
    label: "Изображение",
    family: "sources",
    icon: "image",
    shape: "circle",
    outputs: "figure",
    description: "Показывает изображение, вписывая его в кадр или используя выбранный размер.",
    props: [select("fitMode", "fit", ["fit", "stretch", "cover", "custom"]), n("width", 800, 0, 4000), n("height", 450, 0, 4000), n("x", 0, -4000, 4000), n("y", 0, -4000, 4000), deg("rot", 0), n("opacity", 100, 0, 100)],
    accent: "green",
  },
  {
    type: "Video",
    label: "Видео",
    family: "sources",
    icon: "video",
    shape: "circle",
    outputs: "figure",
    description: "Показывает видеофайл без звука. Воспроизведение подчиняется общей паузе.",
    props: [
      n("width", 560, 0, 4000),
      n("x", 0, -4000, 4000),
      n("y", 0, -4000, 4000),
      bool("play", true),
      bool("loop", true),
      n("opacity", 100, 0, 100),
    ],
    accent: "green",
  },
  {
    type: "Type",
    label: "Надпись",
    family: "sources",
    icon: "type",
    shape: "circle",
    outputs: "figure",
    description: "Текстовое изображение с настройкой размера, цвета и положения; не геометрия.",
    props: [{ name: "value", type: "text", default: "NodaTU" }, n("size", 120, 1, 800), n("x", 0, -4000, 4000), n("y", 0, -4000, 4000), color()],
    accent: "green",
  },
  {
    type: "Signal",
    label: "Сигнал",
    family: "sources",
    icon: "signal",
    shape: "circle",
    outputs: "figure",
    description: "Самоанимирующийся генератор сигнала для текстур и обратной связи.",
    props: [n("frequency", 2, 0, 40, 0.1), n("amplitude", 200, 0, 4000), n("speed", 3, -10, 10, 0.1), n("x", 0, -4000, 4000), n("y", 0, -4000, 4000), color()],
    accent: "green",
  },
  {
    type: "Noise",
    label: "Плавный шум",
    family: "sources",
    icon: "noise",
    shape: "circle",
    outputs: "figure",
    description: "Плавный интерполированный шум. Скорость движения — расширение NodaTU.",
    props: [bool("fullFrame", false), n("width", 240, 0, 4000, 1, "px"), n("height", 136, 0, 4000, 1, "px"), n("x", 0, -4000, 4000, 1, "px"), n("y", 0, -4000, 4000, 1, "px"), n("period", 80, 4, 1000, 1, "px"), n("harmonics", 2, 0, 8), n("roughness", 0.5, 0, 1, 0.01), n("amplitude", 1, 0, 2, 0.01), n("offset", 0.5, 0, 1, 0.01), n("exponent", 1, 0.1, 4, 0.1), select("noiseMode", "monochrome", ["monochrome", "color", "tint"]), color(), n("speed", 0.4, -10, 10, 0.1), n("seed", 0, 0, 9999), n("opacity", 100, 0, 100)],
    accent: "green",
  },
  {
    type: "Cube",
    label: "Куб",
    family: "sources",
    icon: "cube",
    shape: "circle",
    outputs: "figure",
    description: "3D-каркасный куб с перспективной проекцией и поддержкой инстансинга.",
    props: [n("size", 200, 0, 2000), n("x", 0, -3000, 3000), n("y", 0, -3000, 3000), n("z", 0, -3000, 3000), deg("rotX", 0), deg("rotY", 0), deg("rotZ", 0), n("fov", 60, 10, 170), color(), n("strokeWidth", 2, 0, 40, 0.5, "px"), n("opacity", 100, 0, 100, 1, "%")],
    accent: "green",
  },
  {
    type: "Pyramid",
    label: "Пирамида",
    family: "sources",
    icon: "pyramid",
    shape: "circle",
    outputs: "figure",
    description: "3D-каркасная пирамида с перспективной проекцией.",
    props: [n("size", 200, 0, 2000), n("x", 0, -3000, 3000), n("y", 0, -3000, 3000), n("z", 0, -3000, 3000), deg("rotX", 0), deg("rotY", 0), deg("rotZ", 0), n("fov", 60, 10, 170), color(), n("strokeWidth", 2, 0, 40, 0.5, "px"), n("opacity", 100, 0, 100, 1, "%")],
    accent: "green",
  },
  {
    type: "Sphere",
    label: "Сфера",
    family: "sources",
    icon: "sphere",
    shape: "circle",
    outputs: "figure",
    description: "3D-каркасная сфера. Вершины могут становиться инстансами других фигур.",
    props: [n("size", 200, 0, 2000), n("detail", 6, 2, 24), n("x", 0, -3000, 3000), n("y", 0, -3000, 3000), n("z", 0, -3000, 3000), deg("rotX", 0), deg("rotY", 0), deg("rotZ", 0), n("fov", 60, 10, 170), color(), n("strokeWidth", 2, 0, 40, 0.5, "px"), n("opacity", 100, 0, 100, 1, "%")],
    accent: "green",
  },
  {
    type: "Plane",
    label: "Плоскость",
    family: "sources",
    icon: "plane",
    shape: "circle",
    outputs: "figure",
    description: "Подразделённая 3D-плоскость: поле или поверхность для инстансинга.",
    props: [n("width", 800, 0, 8000), n("height", 800, 0, 8000), n("detail", 8, 2, 24), n("x", 0, -3000, 3000), n("y", 0, -3000, 3000), n("z", 0, -3000, 3000), deg("rotX", 90), deg("rotY", 0), deg("rotZ", 0), n("fov", 60, 10, 170), color(), n("strokeWidth", 2, 0, 40, 0.5, "px"), n("opacity", 100, 0, 100, 1, "%")],
    accent: "green",
  },
  {
    type: "Bouncing",
    label: "Отскок",
    family: "sources",
    icon: "bounce",
    shape: "circle",
    outputs: "figure",
    description: "Фигура, которая сама скачет по окну превью.",
    props: [n("radius", 60, 0, 1000), n("speed", 4, 0, 100, 0.1), n("squash", 80, 0, 100), color()],
    accent: "green",
  },
  {
    type: "ISF Parser",
    label: "ISF-парсер (заглушка)",
    family: "sources",
    icon: "isf",
    shape: "circle",
    outputs: "figure",
    description: "Заглушка: загрузка и выполнение ISF-шейдеров пока не реализованы.",
    props: [],
    accent: "green",
  },

  // ---------------------------------------------------------------- EFFECTS
  {
    type: "Blur",
    label: "Размытие",
    family: "effects",
    icon: "blur",
    shape: "rounded",
    outputs: "figure",
    description: "Гауссово размытие входящей цепочки.",
    props: [n("amount", 8, 0, 100, 0.5)],
    accent: "green",
  },
  {
    type: "Chromatic",
    label: "Хроматика",
    family: "effects",
    icon: "chromatic",
    shape: "circle",
    outputs: "figure",
    description: "Разделяет RGB-каналы для хроматической аберрации.",
    props: [n("amount", 6, 0, 80, 0.5), deg("angle", 0)],
    accent: "green",
  },
  {
    type: "Bloom",
    label: "Свечение",
    family: "effects",
    icon: "bloom",
    shape: "circle",
    outputs: "figure",
    description: "Мягкое свечение вокруг ярких участков изображения.",
    props: [n("radius", 30, 0, 100), n("intensity", 60, 0, 200), n("sensitivity", 40, 0, 100)],
    accent: "green",
  },
  {
    type: "Trail",
    label: "Шлейф",
    family: "effects",
    icon: "trail",
    shape: "circle",
    outputs: "figure",
    description: "Смазывает предыдущие кадры позади текущего вывода.",
    props: [pct("decay", 88), n("blur", 2, 0, 40, 0.5), select("blendMode", "screen", ["normal", "add", "screen", "overlay"]), bool("front", true)],
    accent: "green",
  },
  {
    type: "Mask",
    label: "Маска",
    family: "effects",
    icon: "mask",
    shape: "circle",
    outputs: "figure",
    description: "Обрезает фигуру второй фигурой-маской.",
    props: [select("mode", "alpha", ["alpha", "luminance"]), bool("invert", false), { name: "mask", type: "figure", default: "", hidden: true }],
    accent: "green",
  },
  {
    type: "Blend",
    label: "Смешивание",
    family: "effects",
    icon: "blend",
    shape: "circle",
    outputs: "figure",
    description: "Смешивает два и более изображений. Новые входы добавляются автоматически при подключении.",
    props: [select("blendMode", "screen", ["normal", "multiply", "colorburn", "screen", "add", "overlay", "difference"]), pct("opacity", 100), { name: "overlay", type: "figure", default: "", hidden: true }],
    accent: "green",
  },
  {
    type: "Kaleido",
    label: "Калейдоскоп",
    family: "effects",
    icon: "kaleido",
    shape: "circle",
    outputs: "figure",
    description: "Зеркальная калейдоскопическая композиция входа.",
    props: [n("segments", 6, 2, 32), deg("rotation", 0), n("zoom", 100, 10, 400)],
    accent: "green",
  },
  {
    type: "Retro",
    label: "Ретро",
    family: "effects",
    icon: "retro",
    shape: "circle",
    outputs: "figure",
    description: "Пикселизация и постеризация для лоу-фай вида.",
    props: [n("pixels", 4, 1, 64), n("colors", 12, 2, 64), n("scanlines", 20, 0, 100)],
    accent: "green",
  },
  {
    type: "Displace",
    label: "Смещение",
    family: "effects",
    icon: "displace",
    shape: "circle",
    outputs: "figure",
    description: "Смещает изображение по красному и зелёному каналам отдельной карты. Серый 128 — без смещения.",
    props: [n("amountX", 20, -400, 400), n("amountY", 0, -400, 400), { name: "map", type: "figure", default: "", hidden: true }],
    accent: "green",
  },
  {
    type: "3D Rotate",
    label: "Наклон изображения",
    family: "effects",
    icon: "rotate3d",
    shape: "circle",
    outputs: "figure",
    description: "Плоская деформация изображения без настоящей 3D-перспективы.",
    props: [deg("rotX", 0), deg("rotY", 0), deg("rotZ", 0), n("zoom", 100, 10, 400)],
    accent: "green",
  },
  {
    type: "ISF Effect",
    label: "ISF-эффект (заглушка)",
    family: "effects",
    icon: "isf",
    shape: "circle",
    outputs: "figure",
    description: "Заглушка: ISF-шейдеры пока не поддерживаются, вход проходит без изменений.",
    props: [],
    accent: "green",
  },

  // ---------------------------------------------------------------- TOOLS
  {
    type: "Post",
    label: "Пост",
    family: "tools",
    icon: "post",
    shape: "hex",
    outputs: "figure",
    description: "Постобработка и обратная связь: смешивает кадр с предыдущим.",
    props: [
      select("blendMode", "screen", ["normal", "multiply", "colorburn", "screen", "add", "overlay", "dissolve", "difference"]),
      pct("opacity", 60),
      n("scale", 102, 1, 200, 0.5, "%"),
      n("gain", 100, 0, 200, 1, "%"),
    ],
    accent: "green",
  },
  {
    type: "Field",
    label: "Поле",
    family: "tools",
    icon: "field",
    shape: "hex",
    outputs: "number",
    description: "Считывает яркость входа в точке и выдаёт число от min до max.",
    props: [n("min", 0, -10000, 10000), n("max", 100, -10000, 10000), { name: "sample", type: "point", default: "0, 0", hidden: true }],
    accent: "green",
  },
  {
    type: "Geometry Transform",
    label: "Преобразование геометрии",
    family: "tools",
    icon: "move",
    shape: "hex",
    outputs: "figure",
    description: "Сдвигает, масштабирует и поворачивает геометрию инстансов, не превращая её в изображение.",
    props: [n("x", 0, -4000, 4000), n("y", 0, -4000, 4000), n("scale", 100, 0, 400, 1, "%"), deg("rot", 0)],
    accent: "green",
  },
  {
    type: "Instancing",
    label: "Инстансинг",
    family: "tools",
    icon: "instances",
    shape: "hex",
    outputs: "figure",
    description: "Повторяет фигуру по вершинам другой фигуры, создавая группу инстансов.",
    props: [n("count", 120, 1, 4000), n("scale", 20, 0, 400), n("variance", 30, 0, 100)],
    accent: "green",
  },
];

// Every effect and tool can receive an incoming figure. The property is hidden
// from the Properties menu but is available to automatic connection routing.
for (const def of NODE_DEFS) {
  def.props = def.props.map((prop) => applyParamMetadata(def.type, prop));
  if ((def.family === "effects" || def.family === "tools") && !def.props.some((prop) => prop.name === "input" && prop.type === "figure")) {
    def.props = [{ name: "input", type: "figure", default: "", hidden: true }, ...def.props];
  }
}

export const NODE_MAP: Record<string, NodeDef> = NODE_DEFS.reduce(
  (acc, def) => {
    acc[def.type] = def;
    return acc;
  },
  {} as Record<string, NodeDef>,
);

export const FAMILY_LABELS: Record<string, string> = {
  all: "All",
  sources: "Sources",
  streams: "Streams",
  effects: "Effects",
  tools: "Tools",
};

export function defaultProps(type: string): Record<string, string | number | boolean> {
  const def = NODE_MAP[type];
  if (!def) return {};
  return def.props.reduce<Record<string, string | number | boolean>>((acc, prop) => {
    acc[prop.name] = prop.default;
    return acc;
  }, {});
}

export function getDef(type: string): NodeDef | undefined {
  return NODE_MAP[type];
}

export function compatibleProps(fromType: string, toType: string): PropDef[] {
  const from = NODE_MAP[fromType];
  const to = NODE_MAP[toType];
  if (!from || !to) return [];
  return to.props.filter((prop) => prop.type === from.outputs && !(toType === "Particles" && prop.name === "input" && fromType !== "Image"));
}

/** Resolve static property defs plus dynamic Blend figure input slots (input3, input4, ...). */
export function findTargetProp(node: Pick<GraphNode, "type">, property: string): PropDef | undefined {
  const def = NODE_MAP[node.type];
  if (!def) return undefined;
  return def.props.find((prop) => prop.name === property)
    ?? (node.type === "Blend" && isBlendInputProperty(property) ? blendInputPropDef(property) : undefined);
}

/** Graph-aware compatible inputs (expands dynamic figure inputs for Blend without altering static catalog). */
export function compatiblePropsForNode(
  graph: Graph,
  fromType: string,
  toNode: Pick<GraphNode, "id" | "type">,
  excludeConnectionId?: string,
): PropDef[] {
  if (toNode.type === "Blend" && NODE_MAP[fromType]?.outputs === "figure") {
    return blendCandidateInputDefs(graph.connections, toNode.id, excludeConnectionId);
  }
  return compatibleProps(fromType, toNode.type);
}

/** Compatible properties not occupied by a different connection to the same node. */
export function availableConnectionProps(graph: Graph, connection: Connection): PropDef[] {
  const from = graph.nodes.find((node) => node.id === connection.from);
  const to = graph.nodes.find((node) => node.id === connection.to);
  if (!from || !to) return [];
  const occupied = new Set(graph.connections
    .filter((item) => item.to === connection.to && item.id !== connection.id)
    .map((item) => item.property));
  return compatiblePropsForNode(graph, from.type, to, connection.id).filter((prop) => !occupied.has(prop.name));
}

/** Wrap in either direction, skipping occupied inputs. Null means no alternative. */
export function adjacentConnectionProperty(graph: Graph, connection: Connection, direction: -1 | 1): string | null {
  const available = availableConnectionProps(graph, connection);
  const index = available.findIndex((prop) => prop.name === connection.property);
  if (index < 0) return available.length ? available[direction === 1 ? 0 : available.length - 1].name : null;
  if (available.length < 2) return null;
  return available[(index + direction + available.length) % available.length].name;
}

export function isMultiOutputNode(type: string): boolean {
  return type === "Audio Analysis" || type === "OSC Hub";
}

export function nodeOutputChannels(
  node: Pick<GraphNode, "type" | "props">,
  oscEntries?: Map<string, Pick<OscEntry, "text">>
): OutputChannelDef[] {
  if (node.type === "OSC Hub") return oscHubChannels(node, oscEntries);
  return NODE_MAP[node.type]?.outputChannels ?? [];
}

/** Cycle source channels independently of target properties. */
export function adjacentOutputChannel(graph: Graph, connection: Connection, direction: -1 | 1): string | null {
  const from = graph.nodes.find((node) => node.id === connection.from);
  const channels = from ? nodeOutputChannels(from) : [];
  if (!channels.length) return null;
  const index = Math.max(0, channels.findIndex((channel) => channel.id === (connection.channel ?? channels[0].id)));
  return channels[(index + direction + channels.length) % channels.length].id;
}
