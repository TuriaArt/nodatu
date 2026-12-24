# NodaTU OSC Bridge для Bitwig Studio 6.1

Контроллер-скрипт `NodaTU.control.js` собран по образцу встроенного расширения Derivative `TouchDesigner.bwextension` (`TouchDesigner.pdf`), но без необходимости компилировать Java `.bwextension` и с готовыми OSC-адресами для узла **OSC** в NodaTU.

## Установка

1. Скопируйте файл [NodaTU.control.js](NodaTU.control.js) в папку пользовательских скриптов Bitwig Studio:
   - Windows (по умолчанию): `<Документы>\Bitwig Studio\Controller Scripts\`
   - На этом ПК копия уже установлена в: `D:\Documents\Bitwig Studio\Controller Scripts\NodaTU.control.js`
2. Откройте **Bitwig Studio 6.1** → **Settings** → **Controllers** → **Add Controller**.
3. Выберите **TuriaArt** → **NodaTU OSC Bridge** и убедитесь, что переключатель питания горит оранжевым.

MIDI-порты выбирать не нужно — мост работает напрямую по UDP/OSC.

## Настройки по умолчанию (и совместимость с TouchDesigner)

| Параметр в Bitwig Preferences | Значение по умолчанию | Назначение |
| --- | --- | --- |
| `NodaTU IP Address (Requires Restart)` | `127.0.0.1` | IP-адрес компьютера с NodaTU |
| `NodaTU Port (Requires Restart)` | `8080` | UDP-порт приёмника NodaTU |
| `Enable Incoming OSC` | `false` | Опциональное управление Bitwig извне по OSC |
| `Bitwig In Port` | `8089` | Входящий UDP-порт Bitwig (включается вместе с опцией выше) |
| `Send VU Meters` | `true` | Передача пиковых VU-уровней мастера и дорожек 1–8 |
| `Sync → Send Ping & Snapshot` | кнопка | Отправляет `/nodatu/ping = 1` и полный снимок текущих значений |
| `Apply IP / Port → Restart Extension` | кнопка | Перезапуск скрипта после смены IP/порта |
| `Print Outgoing / Incoming Messages` | `false` | Лог OSC-сообщений в консоли контроллеров Bitwig |

Порты не пересекаются со стандартными портами TouchDesigner (`Bitwig In Port: 8088`, `TouchDesigner Port: 9099`), поэтому оба расширения могут стоять рядом.

> **Важно:** как и в `TouchDesigner.pdf`, после изменения `NodaTU IP Address` или `NodaTU Port` нажмите кнопку **Restart Extension** (либо выключите и снова включите питание контроллера в настройках Bitwig).

## Подключение в NodaTU

1. В верхней панели NodaTU откройте **Настройки OSC (UDP)** (иконка волны/OSC).
2. Оставьте порт `8080` и нажмите **Запустить OSC-приёмник**.
3. Нажмите **Sync → Send Ping & Snapshot** в настройках контроллера Bitwig (или запустите воспроизведение / покрутите ручку громкости).
4. Добавьте узел **OSC** на полотно NodaTU и выберите нужный адрес в списке **Принятые адреса**.

## Исходящие OSC-адреса (Bitwig → NodaTU)

### Служебные и проект
- `/nodatu/connected` — `1` при запуске, `0` при выключении скрипта
- `/nodatu/ping`, `/nodatu/pong` — проверка связи
- `/info/extension/init` — строка `"complete"` после инициализации
- `/project/name` — имя открытого проекта Bitwig

### Транспорт
- `/tempo` — темп в BPM (например, `120.0`)
- `/play` — `1` воспроизведение / `0` стоп
- `/record` — `1` / `0` запись в аранжировке
- `/loop` — `1` / `0` цикл (Loop)
- `/timesig/num`, `/timesig/den` — числитель и знаменатель размера (например, `4` и `4`)
- `/position` — позиция в четвертях (float)
- `/position/sec` — позиция в секундах (float)
- `/bar` — номер такта (`1..N`)
- `/beat` — целая доля внутри такта (`1..4` для 4/4)
- `/beat/phase` — фаза внутри четверти (`0.0..1.0`, удобная пила для пульсации)

### Мастер-шина и дорожки 1–8
- `/master/volume` — громкость мастера (`0..1`)
- `/master/vu` — пиковый уровень мастера (`0..1`, при включённом `Send VU Meters`)
- `/track/{1..8}/name` — название дорожки
- `/track/{1..8}/volume` — громкость (`0..1`)
- `/track/{1..8}/pan` — панорама (`0..1`)
- `/track/{1..8}/mute` — `1` / `0`
- `/track/{1..8}/solo` — `1` / `0`
- `/track/{1..8}/vu` — пиковый уровень (`0..1`, только для существующих дорожек)
- `/track/{1..8}/send/{1..2}` — уровни посылов 1 и 2 (`0..1`)

### Макросы устройства и Project Remotes
- `/device/name` — название выбранного устройства
- `/macro/{1..8}` — значения 8 Remote Controls выбранного устройства (`0..1`)
- `/macro/{1..8}/name` — названия 8 Remote Controls выбранного устройства
- `/project/remote/{1..8}` — значения 8 Project Remote Controls (`0..1`)

## Входящие OSC-адреса (опционально, при `Enable Incoming OSC = true`)

Отправляются на `127.0.0.1:8089` (или другой указанный `Bitwig In Port`):
- `/ping` — отвечает `/nodatu/pong = 1` и отправляет снимок
- `/play` — `> 0` play, `0` stop; без аргументов — toggle
- `/stop` — остановка транспорта
- `/record`, `/loop` — `1` / `0`
- `/tempo` — BPM (`20..666`)
- `/master/volume` — `0..1`
- `/track/{1..8}/volume`, `/track/{1..8}/pan` — `0..1`
- `/track/{1..8}/mute`, `/track/{1..8}/solo` — `1` / `0`
- `/macro/{1..8}` — `0..1`
- `/project/remote/{1..8}` — `0..1`
