/**
 * NodaTU OSC Bridge — Bitwig Studio 6.1 Controller Script
 *
 * Архитектура повторяет встроенное расширение Derivative TouchDesigner
 * (OscConfig, OscClient, OscServerImpl, TransportHandler, TrackHandler,
 * MasterTrack, CursorHandler, ProjectRemotesHandler), но использует
 * компактные OSC-адреса, готовые для узла OSC в NodaTU (127.0.0.1:8080).
 *
 * По умолчанию порты не конфликтуют с TouchDesigner (TD: 8088 / 9099,
 * NodaTU: отправка 8080, опциональный приём 8089).
 */

loadAPI(17);
host.setShouldFailOnDeprecatedUse(true);
host.defineController(
  "TuriaArt",
  "NodaTU OSC Bridge",
  "0.1.0",
  "c8e4d1f2-7a3b-4e95-9b1c-4f2d8e6a3c01",
  "TuriaArt"
);
host.defineMidiPorts(0, 0);

var TRACK_COUNT = 8;
var SEND_COUNT = 2;
var MACRO_COUNT = 8;
var PROJECT_REMOTE_COUNT = 8;
var VU_RANGE = 128;

var DEFAULT_SEND_IP = "127.0.0.1";
var DEFAULT_SEND_PORT = 8080;
var DEFAULT_RECV_PORT = 8089;

var NUM_EPSILON = 0.0001;

var oscModule = null;
var txSpace = null;
var oscConnection = null;
var rxSpace = null;
var oscServer = null;

var sendIp = DEFAULT_SEND_IP;
var sendPort = DEFAULT_SEND_PORT;
var recvPort = DEFAULT_RECV_PORT;
var incomingEnabled = false;
var sendVuMeters = true;
var printOutOsc = false;
var printInOsc = false;

var sendMode = "varargs"; // "varargs" | "array"
var initialized = false;
var incomingStarted = false;
var activeRecvPort = -1;
var activeSendIp = "";
var activeSendPort = -1;

var transport = null;
var application = null;
var masterTrack = null;
var trackBank = null;
var cursorTrack = null;
var cursorDevice = null;
var deviceRemotes = null;
var projectRemotes = null;

var beatsPerBar = 4;
var stateCache = {};
var lastSent = {};
var vuCache = {};
var trackExists = [];

function clamp(value, min, max) {
  if (typeof value !== "number" || isNaN(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function clamp01(value) {
  return clamp(value, 0, 1);
}

function normalizePort(raw, fallback) {
  var n = Math.round(Number(raw));
  if (isNaN(n) || n < 1024 || n > 65535) return fallback;
  return n;
}

function normalizeIp(raw) {
  if (typeof raw !== "string") return DEFAULT_SEND_IP;
  var trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : DEFAULT_SEND_IP;
}

function roundValue(value, digits) {
  var factor = Math.pow(10, digits);
  return Math.round(value * factor) / factor;
}

function hasChanged(address, value) {
  if (!Object.prototype.hasOwnProperty.call(lastSent, address)) return true;
  var prev = lastSent[address];
  if (typeof prev === "number" && typeof value === "number") {
    return Math.abs(prev - value) >= NUM_EPSILON;
  }
  return prev !== value;
}

function rawSend(address, value) {
  if (!oscConnection) return false;
  if (sendMode === "array") {
    try {
      oscConnection.sendMessage(address, [value]);
      return true;
    } catch (errArray) {
      if (printOutOsc) {
        println("[NodaTU ERR] sendMessage(array) " + address + ": " + errArray);
      }
      return false;
    }
  }
  try {
    oscConnection.sendMessage(address, value);
    return true;
  } catch (errVarargs) {
    try {
      oscConnection.sendMessage(address, [value]);
      sendMode = "array";
      return true;
    } catch (errFallback) {
      if (printOutOsc) {
        println("[NodaTU ERR] sendMessage " + address + ": " + errFallback);
      }
      return false;
    }
  }
}

function sendOsc(address, value, force) {
  if (value === null || typeof value === "undefined") return;
  if (typeof value === "boolean") value = value ? 1 : 0;
  if (typeof value === "number" && (isNaN(value) || !isFinite(value))) return;

  stateCache[address] = value;

  if (!initialized || !oscConnection) return;
  if (!force && !hasChanged(address, value)) return;

  if (rawSend(address, value)) {
    lastSent[address] = value;
    if (printOutOsc) {
      println("[NodaTU OUT] " + address + " " + value);
    }
  }
}

function sendVu(address, rawLevel) {
  if (!sendVuMeters) return;
  var level = Math.round(clamp(rawLevel, 0, VU_RANGE - 1));
  if (vuCache[address] === level) return;
  vuCache[address] = level;
  var normalized = roundValue(level / (VU_RANGE - 1), 4);
  sendOsc(address, normalized, false);
}

function sendSnapshot() {
  if (!initialized || !oscConnection) return;

  var keys = [];
  var k;
  for (k in stateCache) {
    if (Object.prototype.hasOwnProperty.call(stateCache, k)) {
      keys.push(k);
    }
  }

  var bundled = false;
  if (typeof oscConnection.startBundle === "function" && typeof oscConnection.endBundle === "function") {
    try {
      oscConnection.startBundle();
      bundled = true;
    } catch (errStart) {
      bundled = false;
    }
  }

  var i;
  var failedInBundle = false;
  if (bundled) {
    for (i = 0; i < keys.length; i++) {
      var bk = keys[i];
      if (rawSend(bk, stateCache[bk])) {
        lastSent[bk] = stateCache[bk];
        if (printOutOsc) {
          println("[NodaTU OUT] " + bk + " " + stateCache[bk]);
        }
      } else {
        failedInBundle = true;
      }
    }
    try {
      oscConnection.endBundle();
    } catch (errEnd) {
      failedInBundle = true;
    }
    if (!failedInBundle) return;
  }

  for (i = 0; i < keys.length; i++) {
    var key = keys[i];
    if (rawSend(key, stateCache[key])) {
      lastSent[key] = stateCache[key];
      if (printOutOsc) {
        println("[NodaTU OUT] " + key + " " + stateCache[key]);
      }
    }
  }
}

function connectSender(targetIp, targetPort, notifyOnFailure) {
  if (!oscModule) return false;
  var nextIp = normalizeIp(targetIp);
  var nextPort = normalizePort(targetPort, DEFAULT_SEND_PORT);
  if (!txSpace) {
    txSpace = oscModule.createAddressSpace();
  }
  try {
    oscConnection = oscModule.connectToUdpServer(nextIp, nextPort, txSpace);
    activeSendIp = nextIp;
    activeSendPort = nextPort;
    sendIp = nextIp;
    sendPort = nextPort;
    return true;
  } catch (err) {
    println("[NodaTU ERR] connectToUdpServer(" + nextIp + ":" + nextPort + "): " + err);
    if (notifyOnFailure) {
      host.showPopupNotification("NodaTU: нажмите Restart Extension для нового IP/порта");
    }
    return false;
  }
}

function tryReconnectSender(targetIp, targetPort) {
  var nextIp = normalizeIp(targetIp);
  var nextPort = normalizePort(targetPort, DEFAULT_SEND_PORT);
  if (!initialized) {
    sendIp = nextIp;
    sendPort = nextPort;
    return;
  }
  if (nextIp === activeSendIp && nextPort === activeSendPort) return;

  var prevConn = oscConnection;
  if (connectSender(nextIp, nextPort, true)) {
    lastSent = {};
    sendOsc("/nodatu/connected", 1, true);
    sendSnapshot();
    host.showPopupNotification("NodaTU OSC Bridge -> " + activeSendIp + ":" + activeSendPort);
  } else {
    oscConnection = prevConn;
  }
}

function ensureIncomingServer() {
  if (!initialized || !oscModule || !incomingEnabled) return;
  if (incomingStarted && activeRecvPort === recvPort) return;

  try {
    if (!rxSpace) {
      rxSpace = oscModule.createAddressSpace();
      rxSpace.registerDefaultMethod(handleIncomingOsc);
    }
    if (!oscServer) {
      oscServer = oscModule.createUdpServer(rxSpace);
    }
    oscServer.start(recvPort);
    incomingStarted = true;
    activeRecvPort = recvPort;
    println("[NodaTU] Incoming OSC listening on UDP port " + recvPort);
  } catch (err) {
    incomingStarted = false;
    println("[NodaTU ERR] Failed to start incoming OSC server on port " + recvPort + ": " + err);
    host.showPopupNotification("NodaTU: не удалось открыть входящий порт " + recvPort);
  }
}

function readFirstArg(message) {
  if (!message) return null;
  var tags = "";
  try {
    if (typeof message.getTypeTag === "function") {
      tags = message.getTypeTag() || "";
    }
  } catch (errTag) {
    tags = "";
  }
  var tag = tags.length > 0 ? tags.charAt(0) : "";
  if (tag === ",") tag = tags.length > 1 ? tags.charAt(1) : "";

  try {
    if (tag === "f" && typeof message.getFloat === "function") return Number(message.getFloat(0));
    if (tag === "d" && typeof message.getDouble === "function") return Number(message.getDouble(0));
    if (tag === "i" && typeof message.getInt === "function") return Number(message.getInt(0));
    if (tag === "T") return 1;
    if (tag === "F") return 0;
    if (tag === "b" && typeof message.getBoolean === "function") return message.getBoolean(0) ? 1 : 0;
  } catch (errTyped) {
    // Fallback to generic probes below
  }

  try {
    if (typeof message.getFloat === "function") {
      var f = message.getFloat(0);
      if (f !== null && typeof f !== "undefined" && !isNaN(Number(f))) return Number(f);
    }
  } catch (e1) {}
  try {
    if (typeof message.getDouble === "function") {
      var d = message.getDouble(0);
      if (d !== null && typeof d !== "undefined" && !isNaN(Number(d))) return Number(d);
    }
  } catch (e2) {}
  try {
    if (typeof message.getInt === "function") {
      var iv = message.getInt(0);
      if (iv !== null && typeof iv !== "undefined" && !isNaN(Number(iv))) return Number(iv);
    }
  } catch (e3) {}
  try {
    if (typeof message.getBoolean === "function") {
      var bv = message.getBoolean(0);
      if (bv !== null && typeof bv !== "undefined") return bv ? 1 : 0;
    }
  } catch (e4) {}
  return null;
}

function handleIncomingOsc(source, message) {
  if (!incomingEnabled || !message) return;

  var address = "";
  try {
    address = message.getAddressPattern() || "";
  } catch (errAddr) {
    return;
  }
  var val = readFirstArg(message);

  if (printInOsc) {
    println("[NodaTU IN] " + address + (val === null ? "" : " " + val));
  }

  if (address === "/ping") {
    sendOsc("/nodatu/pong", 1, true);
    sendSnapshot();
    return;
  }

  if (address === "/play") {
    if (val === null) {
      transport.togglePlay();
    } else if (val > 0) {
      transport.play();
    } else {
      transport.stop();
    }
    return;
  }

  if (address === "/stop") {
    transport.stop();
    return;
  }

  if (address === "/record") {
    if (val !== null) transport.isArrangerRecordEnabled().set(val > 0);
    return;
  }

  if (address === "/loop") {
    if (val !== null) transport.isArrangerLoopEnabled().set(val > 0);
    return;
  }

  if (address === "/tempo") {
    if (val !== null) {
      transport.tempo().value().setRaw(clamp(val, 20, 666));
    }
    return;
  }

  if (address === "/master/volume") {
    if (val !== null) masterTrack.volume().value().set(clamp01(val));
    return;
  }

  var matchTrack = /^\/track\/([1-8])\/(volume|pan|mute|solo)$/.exec(address);
  if (matchTrack && val !== null) {
    var trackIndex = parseInt(matchTrack[1], 10) - 1;
    var trackParam = matchTrack[2];
    var track = trackBank.getItemAt(trackIndex);
    if (trackParam === "volume") track.volume().value().set(clamp01(val));
    else if (trackParam === "pan") track.pan().value().set(clamp01(val));
    else if (trackParam === "mute") track.mute().set(val > 0);
    else if (trackParam === "solo") track.solo().set(val > 0);
    return;
  }

  var matchMacro = /^\/macro\/([1-8])$/.exec(address);
  if (matchMacro && val !== null) {
    var macroIndex = parseInt(matchMacro[1], 10) - 1;
    deviceRemotes.getParameter(macroIndex).value().set(clamp01(val));
    return;
  }

  var matchProjectRemote = /^\/project\/remote\/([1-8])$/.exec(address);
  if (matchProjectRemote && val !== null) {
    var remoteIndex = parseInt(matchProjectRemote[1], 10) - 1;
    projectRemotes.getParameter(remoteIndex).value().set(clamp01(val));
  }
}

function setupPreferences() {
  var prefs = host.getPreferences();

  var sendIpSetting = prefs.getStringSetting(
    "NodaTU IP Address (Requires Restart)",
    "OSC Connection",
    32,
    DEFAULT_SEND_IP
  );
  var sendPortSetting = prefs.getNumberSetting(
    "NodaTU Port (Requires Restart)",
    "OSC Connection",
    1024,
    65535,
    1,
    "",
    DEFAULT_SEND_PORT
  );
  var enableIncomingSetting = prefs.getBooleanSetting(
    "Enable Incoming OSC",
    "OSC Connection",
    false
  );
  var recvPortSetting = prefs.getNumberSetting(
    "Bitwig In Port",
    "OSC Connection",
    1024,
    65535,
    1,
    "",
    DEFAULT_RECV_PORT
  );
  var syncSignal = prefs.getSignalSetting(
    "Sync",
    "OSC Connection",
    "Send Ping & Snapshot"
  );
  var restartSignal = prefs.getSignalSetting(
    "Apply IP / Port",
    "OSC Connection",
    "Restart Extension"
  );

  var vuSetting = prefs.getBooleanSetting(
    "Send VU Meters",
    "Streaming",
    true
  );

  var printOutSetting = prefs.getBooleanSetting(
    "Print Outgoing Messages",
    "Debug",
    false
  );
  var printInSetting = prefs.getBooleanSetting(
    "Print Incoming Messages",
    "Debug",
    false
  );

  sendIp = normalizeIp(sendIpSetting.get());
  sendPort = normalizePort(sendPortSetting.getRaw(), DEFAULT_SEND_PORT);
  incomingEnabled = !!enableIncomingSetting.get();
  recvPort = normalizePort(recvPortSetting.getRaw(), DEFAULT_RECV_PORT);
  sendVuMeters = !!vuSetting.get();
  printOutOsc = !!printOutSetting.get();
  printInOsc = !!printInSetting.get();

  sendIpSetting.addValueObserver(function (value) {
    tryReconnectSender(value, sendPort);
  });
  sendPortSetting.addRawValueObserver(function (value) {
    tryReconnectSender(sendIp, value);
  });
  enableIncomingSetting.addValueObserver(function (enabled) {
    incomingEnabled = !!enabled;
    if (incomingEnabled) {
      ensureIncomingServer();
    } else if (initialized && incomingStarted) {
      host.showPopupNotification("NodaTU: перезапустите расширение, чтобы освободить порт " + activeRecvPort);
    }
  });
  recvPortSetting.addRawValueObserver(function (value) {
    recvPort = normalizePort(value, DEFAULT_RECV_PORT);
    if (incomingEnabled && initialized) {
      ensureIncomingServer();
    }
  });
  vuSetting.addValueObserver(function (enabled) {
    sendVuMeters = !!enabled;
    if (!sendVuMeters) {
      vuCache = {};
    }
  });
  printOutSetting.addValueObserver(function (enabled) {
    printOutOsc = !!enabled;
  });
  printInSetting.addValueObserver(function (enabled) {
    printInOsc = !!enabled;
  });
  syncSignal.addSignalObserver(function () {
    sendOsc("/nodatu/ping", 1, true);
    sendSnapshot();
  });
  restartSignal.addSignalObserver(function () {
    host.restart();
  });
}

function setupTransport() {
  transport = host.createTransport();

  transport.tempo().value().addRawValueObserver(function (bpm) {
    sendOsc("/tempo", roundValue(bpm, 3), false);
  });
  transport.isPlaying().addValueObserver(function (playing) {
    sendOsc("/play", playing ? 1 : 0, false);
  });
  transport.isArrangerRecordEnabled().addValueObserver(function (recording) {
    sendOsc("/record", recording ? 1 : 0, false);
  });
  transport.isArrangerLoopEnabled().addValueObserver(function (looping) {
    sendOsc("/loop", looping ? 1 : 0, false);
  });
  transport.timeSignature().numerator().addValueObserver(function (num) {
    if (num >= 1) {
      beatsPerBar = Math.round(num);
      sendOsc("/timesig/num", beatsPerBar, false);
    }
  });
  transport.timeSignature().denominator().addValueObserver(function (den) {
    if (den >= 1) {
      sendOsc("/timesig/den", Math.round(den), false);
    }
  });
  // Важно: не используем deprecated BeatTimeValue.addRawValueObserver!
  transport.playPosition().addValueObserver(function (beats) {
    if (typeof beats !== "number" || isNaN(beats) || !isFinite(beats)) return;
    var barSize = beatsPerBar > 0 ? beatsPerBar : 4;
    var floored = Math.floor(beats);
    var phase = beats - floored;
    var beatInBar = ((floored % barSize) + barSize) % barSize + 1;
    var barNumber = Math.floor(beats / barSize) + 1;

    sendOsc("/position", roundValue(beats, 4), false);
    sendOsc("/beat/phase", roundValue(phase, 4), false);
    sendOsc("/beat", beatInBar, false);
    sendOsc("/bar", barNumber, false);
  });
  transport.playPositionInSeconds().addValueObserver(function (sec) {
    sendOsc("/position/sec", roundValue(sec, 3), false);
  });
}

function setupApplication() {
  application = host.createApplication();
  application.projectName().addValueObserver(function (name) {
    sendOsc("/project/name", typeof name === "string" ? name : "", false);
  });
}

function setupMaster() {
  masterTrack = host.createMasterTrack(0);
  masterTrack.volume().value().addValueObserver(function (value) {
    sendOsc("/master/volume", roundValue(value, 4), false);
  });
  masterTrack.addVuMeterObserver(VU_RANGE, -1, true, function (level) {
    sendVu("/master/vu", level);
  });
}

function bindTrack(index) {
  var n = index + 1;
  var prefix = "/track/" + n;
  var track = trackBank.getItemAt(index);

  trackExists[index] = false;
  track.exists().addValueObserver(function (exists) {
    trackExists[index] = !!exists;
    if (!exists && sendVuMeters) {
      sendVu(prefix + "/vu", 0);
    }
  });
  track.name().addValueObserver(function (name) {
    sendOsc(prefix + "/name", typeof name === "string" ? name : "", false);
  });
  track.volume().value().addValueObserver(function (value) {
    sendOsc(prefix + "/volume", roundValue(value, 4), false);
  });
  track.pan().value().addValueObserver(function (value) {
    sendOsc(prefix + "/pan", roundValue(value, 4), false);
  });
  track.mute().addValueObserver(function (muted) {
    sendOsc(prefix + "/mute", muted ? 1 : 0, false);
  });
  track.solo().addValueObserver(function (soloed) {
    sendOsc(prefix + "/solo", soloed ? 1 : 0, false);
  });
  track.addVuMeterObserver(VU_RANGE, -1, true, function (level) {
    if (!trackExists[index]) return;
    sendVu(prefix + "/vu", level);
  });

  var sendBank = track.sendBank();
  for (var s = 0; s < SEND_COUNT; s++) {
    (function (sendIndex) {
      var sendNum = sendIndex + 1;
      sendBank.getItemAt(sendIndex).value().addValueObserver(function (value) {
        sendOsc(prefix + "/send/" + sendNum, roundValue(value, 4), false);
      });
    })(s);
  }
}

function setupTracks() {
  trackBank = host.createMainTrackBank(TRACK_COUNT, SEND_COUNT, 0);
  for (var i = 0; i < TRACK_COUNT; i++) {
    bindTrack(i);
  }
}

function setupDeviceMacros() {
  cursorTrack = host.createCursorTrack("NodaTUCursor", "NodaTU Cursor", 0, 0, true);
  cursorDevice = cursorTrack.createCursorDevice();
  deviceRemotes = cursorDevice.createCursorRemoteControlsPage(MACRO_COUNT);

  cursorDevice.name().addValueObserver(function (name) {
    sendOsc("/device/name", typeof name === "string" ? name : "", false);
  });

  for (var i = 0; i < MACRO_COUNT; i++) {
    (function (macroIndex) {
      var n = macroIndex + 1;
      var param = deviceRemotes.getParameter(macroIndex);
      param.value().addValueObserver(function (value) {
        sendOsc("/macro/" + n, roundValue(value, 4), false);
      });
      param.name().addValueObserver(function (name) {
        sendOsc("/macro/" + n + "/name", typeof name === "string" ? name : "", false);
      });
    })(i);
  }
}

function setupProjectRemotes() {
  var rootTrack = host.getProject().getRootTrackGroup();
  projectRemotes = rootTrack.createCursorRemoteControlsPage("NodaTUProject", PROJECT_REMOTE_COUNT, "");

  for (var i = 0; i < PROJECT_REMOTE_COUNT; i++) {
    (function (remoteIndex) {
      var n = remoteIndex + 1;
      var param = projectRemotes.getParameter(remoteIndex);
      param.value().addValueObserver(function (value) {
        sendOsc("/project/remote/" + n, roundValue(value, 4), false);
      });
    })(i);
  }
}

function init() {
  oscModule = host.getOscModule();
  setupPreferences();
  setupTransport();
  setupApplication();
  setupMaster();
  setupTracks();
  setupDeviceMacros();
  setupProjectRemotes();

  connectSender(sendIp, sendPort, false);
  initialized = true;

  if (incomingEnabled) {
    ensureIncomingServer();
  }

  sendOsc("/nodatu/connected", 1, true);
  sendOsc("/info/extension/init", "complete", true);
  host.showPopupNotification("NodaTU OSC Bridge -> " + activeSendIp + ":" + activeSendPort);
  println("NodaTU OSC Bridge initialized -> " + activeSendIp + ":" + activeSendPort);
}

function flush() {
  // Обновления отправляются напрямую из observers с дедупликацией.
}

function exit() {
  if (oscConnection) {
    sendOsc("/nodatu/connected", 0, true);
  }
  initialized = false;
  println("NodaTU OSC Bridge exited.");
}
