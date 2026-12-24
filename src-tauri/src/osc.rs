use std::collections::HashMap;
use std::net::UdpSocket;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread::{self, JoinHandle};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;

const MAX_OSC_ENTRIES: usize = 512;
const DEFAULT_HOST: &str = "127.0.0.1";
const LAN_HOST: &str = "0.0.0.0";
const DEFAULT_PORT: u16 = 8080;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OscEntry {
    pub address: String,
    pub value: f64,
    pub values: Vec<f64>,
    pub text: Option<String>,
    pub updated_ms: u64,
    pub count: u64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OscStatus {
    pub running: bool,
    pub host: String,
    pub port: u16,
    pub allow_lan: bool,
    pub total_messages: u64,
    pub error: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OscSnapshot {
    pub running: bool,
    pub host: String,
    pub port: u16,
    pub allow_lan: bool,
    pub total_messages: u64,
    pub error: Option<String>,
    pub entries: Vec<OscEntry>,
}

#[derive(Debug, PartialEq)]
struct DecodedOscMessage {
    address: String,
    values: Vec<f64>,
    text: Option<String>,
}

struct OscState {
    running: bool,
    host: String,
    port: u16,
    allow_lan: bool,
    total_messages: u64,
    error: Option<String>,
    entries: HashMap<String, OscEntry>,
    stop_flag: Option<Arc<AtomicBool>>,
    worker: Option<JoinHandle<()>>,
}

impl OscState {
    fn new() -> Self {
        Self {
            running: false,
            host: DEFAULT_HOST.to_string(),
            port: DEFAULT_PORT,
            allow_lan: false,
            total_messages: 0,
            error: None,
            entries: HashMap::new(),
            stop_flag: None,
            worker: None,
        }
    }

    fn status(&self) -> OscStatus {
        OscStatus {
            running: self.running,
            host: self.host.clone(),
            port: self.port,
            allow_lan: self.allow_lan,
            total_messages: self.total_messages,
            error: self.error.clone(),
        }
    }
}

fn osc_state() -> &'static Mutex<OscState> {
    static STATE: OnceLock<Mutex<OscState>> = OnceLock::new();
    STATE.get_or_init(|| Mutex::new(OscState::new()))
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn read_padded_string(data: &[u8], offset: usize) -> Option<(String, usize)> {
    if offset >= data.len() {
        return None;
    }
    let rel_null = data[offset..].iter().position(|&b| b == 0)?;
    let null_pos = offset + rel_null;
    let s = String::from_utf8_lossy(&data[offset..null_pos]).to_string();
    let next = (null_pos + 4) & !3;
    if next > data.len() {
        return None;
    }
    Some((s, next))
}

fn decode_osc_message(data: &[u8]) -> Option<DecodedOscMessage> {
    let (address, mut pos) = read_padded_string(data, 0)?;
    if !address.starts_with('/') {
        return None;
    }

    let mut values = Vec::new();
    let mut text: Option<String> = None;

    if pos >= data.len() {
        return Some(DecodedOscMessage { address, values, text });
    }

    let (tags, next_pos) = read_padded_string(data, pos)?;
    if !tags.starts_with(',') {
        return Some(DecodedOscMessage { address, values, text });
    }
    pos = next_pos;

    for tag in tags.chars().skip(1) {
        match tag {
            'f' => {
                if pos + 4 > data.len() {
                    break;
                }
                let val = f32::from_be_bytes([data[pos], data[pos + 1], data[pos + 2], data[pos + 3]]) as f64;
                if val.is_finite() {
                    values.push(val);
                }
                pos += 4;
            }
            'd' => {
                if pos + 8 > data.len() {
                    break;
                }
                let val = f64::from_be_bytes([
                    data[pos],
                    data[pos + 1],
                    data[pos + 2],
                    data[pos + 3],
                    data[pos + 4],
                    data[pos + 5],
                    data[pos + 6],
                    data[pos + 7],
                ]);
                if val.is_finite() {
                    values.push(val);
                }
                pos += 8;
            }
            'i' => {
                if pos + 4 > data.len() {
                    break;
                }
                let val = i32::from_be_bytes([data[pos], data[pos + 1], data[pos + 2], data[pos + 3]]) as f64;
                values.push(val);
                pos += 4;
            }
            'h' => {
                if pos + 8 > data.len() {
                    break;
                }
                let val = i64::from_be_bytes([
                    data[pos],
                    data[pos + 1],
                    data[pos + 2],
                    data[pos + 3],
                    data[pos + 4],
                    data[pos + 5],
                    data[pos + 6],
                    data[pos + 7],
                ]) as f64;
                values.push(val);
                pos += 8;
            }
            'T' => values.push(1.0),
            'F' | 'N' | 'I' => values.push(0.0),
            's' | 'S' => {
                let Some((s, next)) = read_padded_string(data, pos) else {
                    break;
                };
                if let Ok(parsed) = s.trim().parse::<f64>() {
                    if parsed.is_finite() {
                        values.push(parsed);
                    }
                }
                if text.is_none() {
                    text = Some(s);
                }
                pos = next;
            }
            'b' => {
                if pos + 4 > data.len() {
                    break;
                }
                let len = i32::from_be_bytes([data[pos], data[pos + 1], data[pos + 2], data[pos + 3]]);
                if len < 0 {
                    break;
                }
                pos += 4;
                let padded = ((len as usize) + 3) & !3;
                if pos + padded > data.len() {
                    break;
                }
                pos += padded;
            }
            'c' | 'r' | 'm' => {
                if pos + 4 > data.len() {
                    break;
                }
                pos += 4;
            }
            't' => {
                if pos + 8 > data.len() {
                    break;
                }
                pos += 8;
            }
            '[' | ']' => {}
            _ => break,
        }
    }

    Some(DecodedOscMessage { address, values, text })
}

fn decode_osc_packet(data: &[u8]) -> Vec<DecodedOscMessage> {
    let mut out = Vec::new();
    decode_osc_packet_into(data, &mut out, 0);
    out
}

fn decode_osc_packet_into(data: &[u8], out: &mut Vec<DecodedOscMessage>, depth: usize) {
    if depth > 8 || data.is_empty() {
        return;
    }
    if data.starts_with(b"#bundle\0") {
        // 8-byte "#bundle\0" + 8-byte timetag
        let mut pos = 16;
        while pos + 4 <= data.len() {
            let size = i32::from_be_bytes([data[pos], data[pos + 1], data[pos + 2], data[pos + 3]]);
            pos += 4;
            if size <= 0 {
                break;
            }
            let end = pos.saturating_add(size as usize);
            if end > data.len() {
                break;
            }
            decode_osc_packet_into(&data[pos..end], out, depth + 1);
            pos = end;
        }
        return;
    }
    if let Some(msg) = decode_osc_message(data) {
        out.push(msg);
    }
}

fn push_padded_string(buf: &mut Vec<u8>, s: &str) {
    buf.extend_from_slice(s.as_bytes());
    buf.push(0);
    while buf.len() % 4 != 0 {
        buf.push(0);
    }
}

fn normalize_address(address: &str) -> String {
    let trimmed = address.trim();
    if trimmed.is_empty() {
        "/nodatu/test".to_string()
    } else if trimmed.starts_with('/') {
        trimmed.to_string()
    } else {
        format!("/{trimmed}")
    }
}

fn encode_osc_float_message(address: &str, value: f32) -> Vec<u8> {
    let mut buf = Vec::with_capacity(32);
    push_padded_string(&mut buf, &normalize_address(address));
    push_padded_string(&mut buf, ",f");
    buf.extend_from_slice(&value.to_be_bytes());
    buf
}

fn stop_worker_internal() -> Result<OscStatus, String> {
    let (stop_flag, worker) = {
        let mut state = osc_state().lock().map_err(|_| "OSC lock poisoned".to_string())?;
        state.running = false;
        (state.stop_flag.take(), state.worker.take())
    };
    if let Some(flag) = stop_flag {
        flag.store(true, Ordering::Relaxed);
    }
    if let Some(handle) = worker {
        let _ = handle.join();
    }
    let state = osc_state().lock().map_err(|_| "OSC lock poisoned".to_string())?;
    Ok(state.status())
}

fn record_messages(messages: Vec<DecodedOscMessage>) {
    if messages.is_empty() {
        return;
    }
    let Ok(mut state) = osc_state().lock() else {
        return;
    };
    let ts = now_ms();
    for msg in messages {
        state.total_messages = state.total_messages.saturating_add(1);
        let value = msg.values.first().copied().unwrap_or(0.0);
        if let Some(existing) = state.entries.get_mut(&msg.address) {
            existing.value = value;
            existing.values = msg.values;
            existing.text = msg.text;
            existing.updated_ms = ts;
            existing.count = existing.count.saturating_add(1);
        } else {
            if state.entries.len() >= MAX_OSC_ENTRIES {
                if let Some(oldest_key) = state
                    .entries
                    .iter()
                    .min_by_key(|(_, entry)| entry.updated_ms)
                    .map(|(k, _)| k.clone())
                {
                    state.entries.remove(&oldest_key);
                }
            }
            let address = msg.address.clone();
            state.entries.insert(
                address.clone(),
                OscEntry {
                    address,
                    value,
                    values: msg.values,
                    text: msg.text,
                    updated_ms: ts,
                    count: 1,
                },
            );
        }
    }
}

#[tauri::command]
pub fn start_osc_server(port: u16, allow_lan: Option<bool>) -> Result<OscStatus, String> {
    if port < 1024 {
        return Err("Порт должен быть в диапазоне 1024–65535".to_string());
    }
    let lan = allow_lan.unwrap_or(false);
    let host = if lan { LAN_HOST } else { DEFAULT_HOST };

    {
        let state = osc_state().lock().map_err(|_| "OSC lock poisoned".to_string())?;
        if state.running && state.port == port && state.host == host {
            return Ok(state.status());
        }
    }

    // Join any previous listener thread outside the lock so the UDP socket is released before rebinding.
    let _ = stop_worker_internal()?;

    let bind_addr = format!("{host}:{port}");
    let socket = match UdpSocket::bind(&bind_addr) {
        Ok(sock) => sock,
        Err(err) => {
            let msg = format!(
                "Не удалось открыть UDP-порт {port} ({bind_addr}): {err}. Возможно, порт занят (например, TouchDesigner)."
            );
            if let Ok(mut state) = osc_state().lock() {
                state.running = false;
                state.host = host.to_string();
                state.port = port;
                state.allow_lan = lan;
                state.error = Some(msg.clone());
            }
            return Err(msg);
        }
    };

    if let Err(err) = socket.set_read_timeout(Some(Duration::from_millis(100))) {
        let msg = format!("Не удалось настроить таймаут UDP-сокета: {err}");
        if let Ok(mut state) = osc_state().lock() {
            state.error = Some(msg.clone());
        }
        return Err(msg);
    }

    let stop_flag = Arc::new(AtomicBool::new(false));
    let worker_flag = stop_flag.clone();

    let worker = thread::spawn(move || {
        let mut buf = vec![0u8; 65_536];
        while !worker_flag.load(Ordering::Relaxed) {
            match socket.recv_from(&mut buf) {
                Ok((len, _addr)) => {
                    let decoded = decode_osc_packet(&buf[..len]);
                    record_messages(decoded);
                }
                Err(ref err)
                    if err.kind() == std::io::ErrorKind::WouldBlock
                        || err.kind() == std::io::ErrorKind::TimedOut =>
                {
                    continue;
                }
                Err(err) => {
                    if !worker_flag.load(Ordering::Relaxed) {
                        if let Ok(mut state) = osc_state().lock() {
                            state.error = Some(format!("Ошибка чтения UDP: {err}"));
                            state.running = false;
                        }
                    }
                    break;
                }
            }
        }
    });

    let mut state = osc_state().lock().map_err(|_| "OSC lock poisoned".to_string())?;
    state.running = true;
    state.host = host.to_string();
    state.port = port;
    state.allow_lan = lan;
    state.error = None;
    state.stop_flag = Some(stop_flag);
    state.worker = Some(worker);
    Ok(state.status())
}

#[tauri::command]
pub fn stop_osc_server() -> Result<OscStatus, String> {
    stop_worker_internal()
}

#[tauri::command]
pub fn get_osc_snapshot() -> OscSnapshot {
    let Ok(state) = osc_state().lock() else {
        return OscSnapshot {
            running: false,
            host: DEFAULT_HOST.to_string(),
            port: DEFAULT_PORT,
            allow_lan: false,
            total_messages: 0,
            error: Some("OSC lock poisoned".to_string()),
            entries: Vec::new(),
        };
    };
    let mut entries: Vec<OscEntry> = state.entries.values().cloned().collect();
    entries.sort_by(|a, b| a.address.cmp(&b.address));
    OscSnapshot {
        running: state.running,
        host: state.host.clone(),
        port: state.port,
        allow_lan: state.allow_lan,
        total_messages: state.total_messages,
        error: state.error.clone(),
        entries,
    }
}

#[tauri::command]
pub fn clear_osc_entries() -> Result<(), String> {
    let mut state = osc_state().lock().map_err(|_| "OSC lock poisoned".to_string())?;
    state.entries.clear();
    state.total_messages = 0;
    Ok(())
}

#[tauri::command]
pub fn send_test_osc(port: u16, address: String, value: f32) -> Result<(), String> {
    let socket = UdpSocket::bind("127.0.0.1:0")
        .map_err(|err| format!("Не удалось создать тестовый UDP-сокет: {err}"))?;
    let packet = encode_osc_float_message(&address, value);
    socket
        .send_to(&packet, format!("127.0.0.1:{port}"))
        .map_err(|err| format!("Не удалось отправить тестовый OSC-пакет на порт {port}: {err}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn encode_osc_message(address: &str, tags: &str, payload: &[u8]) -> Vec<u8> {
        let mut buf = Vec::new();
        push_padded_string(&mut buf, address);
        push_padded_string(&mut buf, tags);
        buf.extend_from_slice(payload);
        buf
    }

    #[test]
    fn decodes_single_and_multi_arg_osc_messages() {
        let mut payload = Vec::new();
        payload.extend_from_slice(&0.75f32.to_be_bytes());
        payload.extend_from_slice(&42i32.to_be_bytes());
        push_padded_string(&mut payload, "Bitwig");
        // 'T' and 'F' carry no payload bytes
        let packet = encode_osc_message("/track/1/state", ",fisTF", &payload);
        let decoded = decode_osc_packet(&packet);
        assert_eq!(decoded.len(), 1);
        let msg = &decoded[0];
        assert_eq!(msg.address, "/track/1/state");
        assert_eq!(msg.values, vec![0.75, 42.0, 1.0, 0.0]);
        assert_eq!(msg.text.as_deref(), Some("Bitwig"));
    }

    #[test]
    fn decodes_osc_bundle() {
        let m1 = encode_osc_float_message("/tempo", 124.0);
        let m2 = encode_osc_float_message("/beat", 3.0);
        let mut bundle = Vec::new();
        bundle.extend_from_slice(b"#bundle\0");
        bundle.extend_from_slice(&1u64.to_be_bytes());
        bundle.extend_from_slice(&(m1.len() as i32).to_be_bytes());
        bundle.extend_from_slice(&m1);
        bundle.extend_from_slice(&(m2.len() as i32).to_be_bytes());
        bundle.extend_from_slice(&m2);

        let decoded = decode_osc_packet(&bundle);
        assert_eq!(decoded.len(), 2);
        assert_eq!(decoded[0].address, "/tempo");
        assert_eq!(decoded[0].values, vec![124.0]);
        assert_eq!(decoded[1].address, "/beat");
        assert_eq!(decoded[1].values, vec![3.0]);
    }

    #[test]
    fn udp_loopback_roundtrip() {
        let free_port = {
            let sock = UdpSocket::bind("127.0.0.1:0").expect("bind ephemeral");
            sock.local_addr().unwrap().port()
        };
        let _ = clear_osc_entries();
        let status = start_osc_server(free_port, Some(false)).expect("start_osc_server failed");
        assert!(status.running);
        assert_eq!(status.port, free_port);

        send_test_osc(free_port, "/tempo".to_string(), 128.5).expect("send_test_osc failed");

        let mut found = false;
        for _ in 0..20 {
            let snap = get_osc_snapshot();
            if let Some(entry) = snap.entries.iter().find(|e| e.address == "/tempo") {
                assert!((entry.value - 128.5).abs() < 1e-4);
                found = true;
                break;
            }
            thread::sleep(Duration::from_millis(25));
        }

        let stopped = stop_osc_server().expect("stop_osc_server failed");
        assert!(!stopped.running);
        assert!(found, "Expected /tempo=128.5 via UDP loopback");
    }
}
