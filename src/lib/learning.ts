export type LearningLanguage = "ru" | "en";
export type Localized = Record<LearningLanguage, string>;
const l = (ru: string, en: string): Localized => ({ ru, en });

export interface LearningSection {
  title: Localized;
  paragraphs?: Localized[];
  items?: Localized[];
  keys?: { keys: string[]; label: Localized }[];
  tip?: Localized;
}

export interface LearningPage {
  id: string;
  group: "start" | "guide" | "reference" | "appendix";
  title: Localized;
  lead: Localized;
  sections: LearningSection[];
}

export const LEARNING_GROUPS = {
  start: l("Начало работы", "Getting started"),
  guide: l("Краткий гид", "Quick guide"),
  reference: l("Справочник узлов", "Node reference"),
  appendix: l("Приложение", "Appendix"),
};

export const LEARNING_PAGES: LearningPage[] = [
  {
    id: "welcome", group: "start", title: l("Добро пожаловать в NodaTU", "Welcome to NodaTU"),
    lead: l("Создавайте живую графику, соединяя узлы. Превью показывает результат вашего графа, а не отдельную анимацию.", "Create live graphics by connecting nodes. The preview shows the result of your graph, not a separate animation."),
    sections: [
      { title: l("Идея проста", "The idea is simple"), paragraphs: [l("Источник рисует фигуру, поток управляет её свойствами, эффект изменяет результат. Соединённые узлы образуют граф, который вычисляется заново на каждом кадре.", "A source draws a figure, a stream drives its properties, and an effect processes the result. Connected nodes form a graph that is evaluated on every frame.")], items: [l("Добавьте Круг из библиотеки: на выводе появится только круг.", "Add a Circle from the library: only a circle appears in the output."), l("Измените радиус или цвет в параметрах. Результат виден сразу.", "Change its radius or colour in the properties panel. The result updates immediately."), l("Добавьте Волну через «+» и подключите её к X, чтобы круг двигался.", "Use the plus button to add a Wave and connect it to X to move the circle.")] },
      { title: l("Работает в браузере", "Made for the browser"), paragraphs: [l("Устанавливать ничего не нужно. Проекты сохраняются в этом браузере, а экспорт .nod позволяет перенести граф на другой компьютер. Медиафайлы выбираются локально и не отправляются на сервер.", "There is nothing to install. Projects are saved in this browser, and a .nod export lets you move a graph to another computer. Media files are selected locally and are not uploaded to a server.")], tip: l("Библиотеку можно перемещать за заголовок. Tab открывает её поиск, Enter добавляет выбранный узел.", "Drag the library by its header to place it anywhere. Tab opens its search and Enter adds the selected node.") },
    ],
  },
  {
    id: "introduction", group: "start", title: l("Введение", "Introduction"),
    lead: l("NodaTU - визуальный редактор для генеративной графики, движения и экспериментов со звуком.", "NodaTU is a visual editor for generative graphics, motion and sound-driven experiments."),
    sections: [
      { title: l("Думайте связями", "Think in connections"), paragraphs: [l("Не нужно писать программу, чтобы анимировать фигуру. Подключите выход одного узла к свойству другого: Число задаёт размер, Цвет задаёт заливку, Волна меняет положение со временем.", "You do not need to write a program to animate a shape. Connect one node's output to another node's property: Number sets a size, Color sets the fill, and Wave changes a position over time."), l("Граф остаётся редактируемым: узлы можно двигать и группировать, связи переключать, а неудачное действие отменить через Ctrl/Cmd+Z.", "The graph stays editable: move and select nodes, switch connections, and undo a change with Ctrl/Cmd+Z.")] },
      { title: l("Без скрытого результата", "No hidden picture"), paragraphs: [l("В графе нет источников - окно вывода скрыто. Источники появляются в композиции автоматически; специальный узел вывода не нужен. Эффекты работают с подключённой к ним цепочкой.", "With no sources in the graph, the output window is hidden. Sources enter the composition automatically; no special output node is required. Effects process the chain connected to them.")] },
    ],
  },
  {
    id: "nodes101", group: "start", title: l("Основы узлов", "Nodes 101"),
    lead: l("У каждого узла есть семейство, тип выхода и набор свойств. Эти три вещи объясняют, как его использовать.", "Every node has a family, an output type and a set of properties. These three things describe how to use it."),
    sections: [
      { title: l("Четыре семейства", "Four families"), items: [l("Источники рисуют графику: Круг, Квадрат, Сетка, Сфера, Изображение и Видео.", "Sources draw graphics: Circle, Square, Grid, Sphere, Image and Video."), l("Потоки выдают значения: Число, Счётчик, Волна, Цвет, Точка, Мышь, Аудио и MIDI CC.", "Streams produce values: Number, Counter, Wave, Color, Point, Mouse, Audio and MIDI CC."), l("Эффекты обрабатывают вход: Размытие, Свечение, Шлейф, Хроматика, Смешивание и другие.", "Effects process an input: Blur, Bloom, Trail, Chromatic, Blend and others."), l("Инструменты помогают с композицией и данными: например, Пост и Поле.", "Tools help with composition and data, such as Post and Field.")] },
      { title: l("Свойства и типы данных", "Properties and data types"), paragraphs: [l("Основные типы: число, цвет, точка, текст, логическое значение и фигура. Соединять можно только совместимые типы. Например, Цвет подходит для color, а Число - для radius, X или поворота.", "The main types are number, colour, point, text, boolean and figure. Only compatible types connect. For example, Color can drive color, while Number can drive radius, X or rotation.")], tip: l("Имя на проводе - свойство, которым управляет эта связь. Нажмите на подпись, чтобы перейти к следующему свободному совместимому свойству.", "A wire label names the property it drives. Click the label to cycle to the next free compatible property.") },
    ],
  },
  {
    id: "speedguide", group: "start", title: l("Экспресс-гайд", "One-minute guide"),
    lead: l("Соберите первую анимацию за четыре действия.", "Build your first animation in four steps."),
    sections: [
      { title: l("1. Добавьте источник", "1. Add a source"), paragraphs: [l("Нажмите Tab, найдите Круг и нажмите Enter. Окно вывода появится автоматически. Правый клик по узлу открывает его параметры.", "Press Tab, search for Circle, then press Enter. The output window appears automatically. Right-click the node to open its properties.")] },
      { title: l("2. Добавьте управление", "2. Add a control"), paragraphs: [l("Выделите круг и нажмите «+» рядом с ним. Выберите Волну: она подключится к свободному числовому свойству. Нажимайте на подпись связи, пока она не станет X.", "Select the circle and click the plus button next to it. Choose Wave: it connects to a free numeric property. Click the wire label until it reads X.")] },
      { title: l("3. Настройте цвет и движение", "3. Shape colour and motion"), paragraphs: [l("В параметрах Волны измените амплитуду и частоту. Через «+» Круга добавьте Цвет и выберите оттенок на цветовом круге. Оба изменения сразу видны в выводе.", "Adjust the Wave's amplitude and frequency in its properties. Use the Circle's plus button to add Color and choose a hue on its colour wheel. Both changes are visible immediately.")] },
      { title: l("4. Сохраните результат", "4. Keep the result"), paragraphs: [l("Пауза в шапке замораживает анимацию. Кнопка записи в окне вывода записывает видео; повторное нажатие скачивает WebM. Ctrl/Cmd+S сохраняет граф локально.", "Pause in the toolbar freezes the animation. The record button in the output window captures a video; click again to download a WebM. Ctrl/Cmd+S saves the graph locally.")], tip: l("Ctrl/Cmd+Z отменяет добавление, соединение, перемещение и удаление узлов.", "Ctrl/Cmd+Z undoes adding, connecting, moving and deleting nodes.") },
    ],
  },
  {
    id: "ui", group: "guide", title: l("Обзор интерфейса", "UI overview"),
    lead: l("Две панели инструментов, холст и окно вывода. Остальные панели открываются по необходимости.", "Two toolbars, a canvas and an output window. Other panels appear when you need them."),
    sections: [
      { title: l("Верхняя панель", "The top toolbar"), paragraphs: [l("Слева находятся меню проекта, название, воспроизведение, Слои и общие действия. Значок вилки открывает все параметры выделенного узла. Справа - Обучение, Экспорт, аудиовход и аккаунт.", "On the left are the project menu, title, playback, Layers and common actions. The plug icon opens all properties of the selected node. On the right are Learn, Export, audio input and the account menu.")] },
      { title: l("Окно вывода", "The output window"), paragraphs: [l("За левую верхнюю ручку окно перемещается; любое ребро или угол меняет размер. Внутри есть снимок кадра, запись, настройки и полноэкранный режим. При пустом графе окно скрывается.", "Move the window using its upper-left handle; resize it from any edge or corner. Its controls include a still capture, recording, settings and fullscreen. The window is hidden when the graph is empty.")] },
      { title: l("Плавающая библиотека", "The floating library"), paragraphs: [l("Перетащите заголовок библиотеки в удобное место и растяните панель за любое ребро или угол — размер не ограничен, только экраном. Поиск работает по названию и описанию. Положение и размер запоминаются в этом браузере.", "Drag the library header to a convenient place and resize the panel by any edge or corner — size is limited only by the screen. Search matches names and descriptions. Its position and size are remembered in this browser.")] },
    ],
  },
  {
    id: "editor", group: "guide", title: l("Редактор", "The editor"),
    lead: l("Управляйте графом напрямую: центр узла - перемещение, выходной край - связь, пустой холст - рамка.", "Work directly on the graph: the node centre moves it, the output edge starts a wire, and the empty canvas starts a selection box."),
    sections: [
      { title: l("Основные действия", "Essential actions"), keys: [
        { keys: ["Tab"], label: l("Открыть библиотеку", "Open the library") },
        { keys: ["Space", "Drag"], label: l("Панорамировать холст", "Pan the canvas") },
        { keys: ["Scroll"], label: l("Приблизить или отдалить", "Zoom in or out") },
        { keys: ["G"], label: l("Привязка к сетке", "Snap to grid") },
        { keys: ["H"], label: l("Показать весь граф", "Fit the whole graph") },
        { keys: ["Delete"], label: l("Удалить выделенные узлы", "Delete selected nodes") },
      ] },
      { title: l("Множественное выделение", "Multiple selection"), paragraphs: [l("Обведите узлы рамкой на пустом холсте. Shift+клик добавляет или убирает отдельный узел, Shift+рамка дополняет выделение. Клик по пустому месту снимает выделение. Если тянуть выделенный узел, перемещается вся группа вместе с проводами.", "Drag a selection box on the empty canvas. Shift-click toggles an individual node; Shift-drag adds nodes to the selection. Click empty space to clear it. Drag a selected node to move the whole group and its wires.")], tip: l("Панорамировать можно и средней кнопкой мыши. Одно Ctrl/Cmd+Z отменяет всё групповое перемещение или удаление.", "You can also pan with the middle mouse button. One Ctrl/Cmd+Z undoes an entire group move or deletion.") },
    ],
  },
  {
    id: "properties", group: "guide", title: l("Меню свойств", "Properties"),
    lead: l("Правый клик по узлу (пункт «Свойства») или вилка в шапке открывает его параметры. Изменения применяются без подтверждения. Двойной клик разворачивает узел в карточку.", "Right-click a node and choose Properties, or use the toolbar plug icon, to open its parameters. Changes apply without a confirmation step. Double-click expands the node into a labelled card."),
    sections: [
      { title: l("Компактные настройки", "Compact controls"), items: [l("Числа: двигайте ползунок или введите точное значение в поле.", "Numbers: drag a slider or type an exact value into the field."), l("Логические свойства: нажмите переключатель.", "Boolean properties: click the switch."), l("Режимы: выберите значение в выпадающем списке.", "Modes: choose a value from the dropdown."), l("Цвет: используйте палитру или цветовой круг; оттенок, насыщенность и яркость связаны с числовыми полями.", "Colour: use the swatch or colour wheel; hue, saturation and lightness stay linked to the numeric fields.")] },
      { title: l("Когда вход уже подключён", "When a property is connected"), paragraphs: [l("Вместо ручного поля видно имя управляющего узла. Крестик рядом разрывает связь и возвращает ручное управление. Системные входы, например input и instance, задаются соединениями.", "A connected property displays the name of the node driving it instead of a manual field. The close button disconnects that input and restores manual control. System inputs such as input and instance are set through wires.")] },
    ],
  },
  {
    id: "connections", group: "guide", title: l("Связи", "Connections"),
    lead: l("Связь передаёт данные в конкретное свойство. Подпись на проводе показывает, в какое именно.", "A connection sends data into a particular property. The label on its wire shows which one."),
    sections: [
      { title: l("Плюс и выходная грань - разные действия", "The plus button and output edge have different jobs"), paragraphs: [l("«+» у Круга предлагает управляющие потоки и эффекты: Цвет, Волну, Число, Движение, Свечение. Поток подключается к свободному свойству Круга, а эффект обрабатывает его выход. Другие источники в этом списке не нужны и не показываются.", "The Circle's plus button suggests controllers and effects: Color, Wave, Number, Move and Bloom. A stream connects to a free Circle property; an effect processes its output. Other sources do not belong in this list and are not shown."), l("Чтобы вручную соединить существующие узлы, тяните от правой или нижней грани. Если отпустить провод над пустым местом, он останется висеть со списком совместимых продолжений. Esc или клик мимо отменяет действие.", "To connect existing nodes manually, drag from the right or bottom edge. Release over empty space to leave a pending wire with compatible downstream nodes. Escape or a click elsewhere cancels it.")] },
      { title: l("Переназначение свойства", "Changing the target property"), paragraphs: [l("Нажимайте на подпись провода для переключения совместимых свойств. Правый клик открывает полный список и команду отключения. Занятые входы недоступны.", "Click a wire label to cycle compatible properties. Right-click to see the complete list and the disconnect command. Occupied inputs are unavailable.")] },
    ],
  },
  {
    id: "animating", group: "guide", title: l("Анимация и звук", "Animation and audio"),
    lead: l("Движение получается, когда свойство получает значения, меняющиеся со временем.", "Motion happens when a property receives values that change over time."),
    sections: [
      { title: l("Волна и Счётчик", "Wave and Counter"), paragraphs: [l("Волна плавно колеблется: частота задаёт темп, амплитуда - размах, смещение - середину диапазона. Счётчик увеличивает число и подходит для поворота и оттенка. Подключите их к X, radius, rot или hue.", "Wave oscillates smoothly: frequency sets the pace, amplitude the range, and offset the centre value. Counter increases a number, making it useful for rotation and hue. Connect them to X, radius, rot or hue.")], tip: l("Пауза замораживает окно вывода, Волны и Счётчики. Аудиовход может оставаться подключённым для мониторинга.", "Pause freezes the output, Waves and Counters. An audio input may remain connected for monitoring.") },
      { title: l("Системный звук или микрофон", "System audio or microphone"), paragraphs: [l("В настройках аудио выберите источник. Для системного звука браузер предложит вкладку, окно или экран; включите передачу звука в его диалоге. Если аудиодорожки нет, NodaTU сообщит об этом, а не подменит источник микрофоном.", "Choose an input in Audio settings. For system audio, the browser offers a tab, window or screen; enable audio sharing in that dialog. If no audio track is returned, NodaTU reports this instead of silently switching to the microphone."), l("Узел Аудио превращает уровень входа в число. MIDI CC считывает значения ручек контроллера. Поддержка системного звука зависит от браузера и операционной системы.", "Audio converts the input level into a number. MIDI CC reads the knobs on a controller. System audio support depends on the browser and operating system.")] },
    ],
  },
  {
    id: "saving", group: "guide", title: l("Сохранение и экспорт", "Saving and export"),
    lead: l("Храните граф локально, переносите его файлом .nod или записывайте результат в видео.", "Keep the graph locally, transfer it as a .nod file, or record the output as a video."),
    sections: [
      { title: l("Проект", "The project"), paragraphs: [l("Автосохранение хранит изменения в этом браузере. Ctrl/Cmd+S сохраняет вручную. В главном меню доступны импорт и экспорт .nod. Локальные медиафайлы после перезагрузки нужно выбрать снова.", "Autosave stores changes in this browser. Ctrl/Cmd+S saves manually. The main menu offers .nod import and export. Local media files must be selected again after a reload.")] },
      { title: l("Снимок и запись", "Stills and recording"), paragraphs: [l("Камера в окне вывода скачивает PNG. Кнопка «Запись» записывает только изображение вывода, не интерфейс редактора. При остановке скачивается WebM без звука. На время записи лучше не закрывать окно вывода.", "The camera in the output window downloads a PNG. Record captures only the output image, not the editor interface. Stopping downloads a silent WebM. Keep the output window open during recording.")] },
      { title: l("Прозрачный фон", "Transparent background"), paragraphs: [l("В настройках рендера включите прозрачный фон. Шахматная подложка помогает увидеть прозрачные участки и не входит в сам граф.", "Enable a transparent background in the render settings. The checkerboard helps identify transparent areas and is not part of the graph.")] },
    ],
  },
  {
    id: "families", group: "reference", title: l("Семейства и слои", "Families and layers"),
    lead: l("Семейство говорит о роли узла. Слой - это отдельная выходная цепочка графа.", "A family describes a node's role. A layer is a separate output chain of the graph."),
    sections: [
      { title: l("Источники, потоки, эффекты, инструменты", "Sources, streams, effects, tools"), paragraphs: [l("Круг или Сфера могут рисоваться сами. Цвет или Число ничего не рисуют: их выход управляет свойством. Эффекту нужен вход-фигура. Инструменты выполняют специальные операции, например выборку яркости Полем.", "A Circle or Sphere can draw on its own. Color and Number do not draw: their output drives a property. An effect needs a figure input. Tools perform special operations, such as Field sampling brightness.")] },
      { title: l("Слои в одной панели", "One layers panel"), paragraphs: [l("Нажмите значок Слои. Верхняя строка - передний слой. Перетаскивайте строки за точки слева, чтобы изменить порядок: изображение обновляется ещё во время перетаскивания. Стрелки и отдельное дублирующее окно не нужны.", "Click Layers. The top row is the frontmost layer. Drag a row by its left-hand grip to change the order: the image updates during the drag. No arrow buttons or separate duplicate window are needed."), l("В этой же строке доступны непрозрачность, режим наложения, глазок и удаление. Правый край панели растягивает её по ширине. При выборе слоя его узлы выделяются на холсте; при изменении настроек информация появляется прямо в окне вывода.", "The same row includes opacity, blend mode, visibility and deletion. Drag the panel's right edge to make it wider. Selecting a layer highlights its nodes; changing a setting displays feedback in the output window.")], tip: l("Ctrl/Cmd+Z отменяет перестановку слоёв одним действием. Перемещение панели библиотеки за её заголовок не меняет порядок слоёв.", "Ctrl/Cmd+Z undoes a layer reorder in one step. Moving the library by its header does not change layer order.") },
    ],
  },
  {
    id: "post", group: "reference", title: l("Пост и обратная связь", "Post and feedback"),
    lead: l("Смешивание соседних кадров создаёт шлейфы и накапливающиеся изменения.", "Blending neighbouring frames creates trails and accumulated transformations."),
    sections: [
      { title: l("Пост", "Post"), paragraphs: [l("Подключите цепочку к Посту. Он смешивает текущую картинку с предыдущим кадром. Прозрачность задаёт силу обратной связи, масштаб увеличивает или уменьшает прошлый кадр, усиление меняет его яркость.", "Connect a chain to Post. It blends the current picture with the previous frame. Opacity controls the feedback amount, scale enlarges or shrinks the old frame, and gain adjusts its brightness.")] },
      { title: l("Шлейф", "Trail"), paragraphs: [l("Шлейф сохраняет следы движущегося объекта. Большое затухание оставляет след дольше; размытие смягчает его. Для эксперимента соедините Волну с X Круга, а Круг - со Шлейфом.", "Trail keeps traces of a moving object. A higher decay value keeps them longer; blur softens them. Try a Wave driving a Circle's X, followed by a Trail.")] },
      { title: l("Два разных режима смешивания", "Two different blend stages"), paragraphs: [l("blendMode узла Пост или Шлейф относится к его внутренней обработке. Режим в панели Слои смешивает уже готовую цепочку с остальной композицией. Это независимые настройки.", "A Post or Trail node's blendMode controls its internal processing. The mode in Layers blends the finished chain with the rest of the composition. They are independent settings.")] },
    ],
  },
  {
    id: "shortcuts", group: "appendix", title: l("Горячие клавиши", "Keyboard shortcuts"),
    lead: l("В macOS используйте Cmd вместо Ctrl. Во время ввода текста обычные клавиши остаются у поля.", "On macOS use Cmd instead of Ctrl. While typing, ordinary keys stay with the text field."),
    sections: [
      { title: l("Проект и история", "Project and history"), keys: [
        { keys: ["Ctrl", "S"], label: l("Сохранить проект", "Save project") },
        { keys: ["Ctrl", "O"], label: l("Открыть проекты", "Open projects") },
        { keys: ["Ctrl", "Z"], label: l("Отменить", "Undo") },
        { keys: ["Ctrl", "Shift", "Z"], label: l("Повторить", "Redo") },
        { keys: ["Ctrl", "C / X / V"], label: l("Копировать / вырезать / вставить узлы", "Copy / cut / paste nodes") },
        { keys: ["Delete"], label: l("Удалить выделение", "Delete selection") },
      ] },
      { title: l("Холст и библиотека", "Canvas and library"), keys: [
        { keys: ["Tab"], label: l("Открыть библиотеку; внутри - сменить семейство", "Open the library; inside it, switch family") },
        { keys: ["↑", "↓", "Enter"], label: l("Выбрать и добавить узел", "Choose and add a node") },
        { keys: ["Space", "Drag"], label: l("Панорамировать", "Pan") },
        { keys: ["G"], label: l("Привязка к сетке", "Snap to grid") },
        { keys: ["H"], label: l("Весь граф", "Fit graph") },
        { keys: ["+ / -"], label: l("Масштаб холста", "Canvas zoom") },
        { keys: ["I"], label: l("Параметры выбранного узла", "Selected node properties") },
        { keys: ["Esc"], label: l("Отменить незавершённую связь или закрыть панель", "Cancel a pending wire or close a panel") },
      ] },
    ],
  },
  {
    id: "credits", group: "appendix", title: l("О проекте", "About this project"),
    lead: l("NodaTU - самостоятельная браузерная реализация редактора, вдохновлённая Nodalin.", "NodaTU is an independent browser-based editor implementation inspired by Nodalin."),
    sections: [
      { title: l("Документация и авторство", "Documentation and attribution"), paragraphs: [l("Оригинальная документация Nodalin находится по ссылке внизу меню. Интерфейс, граф и рендер NodaTU реализованы в этом проекте отдельно. Это не официальный клиент Nodalin.", "The original Nodalin documentation is linked at the bottom of the sidebar. NodaTU's interface, graph and rendering are implemented independently in this project. This is not an official Nodalin client.")] },
      { title: l("Данные и ограничения", "Data and limitations"), paragraphs: [l("Приложение использует React, TypeScript, Canvas и Web Audio. Проекты хранятся локально. Доступ к экрану, микрофону и MIDI всегда требует разрешения браузера. Переключатель RU / EN переводит весь раздел обучения, включая заголовки и поиск.", "The app uses React, TypeScript, Canvas and Web Audio. Projects are stored locally. Screen, microphone and MIDI access always require browser permission. RU / EN switches the complete learning section, including headings and search.")] },
    ],
  },
];