use std::collections::{HashMap, VecDeque};
use std::f32::consts::PI;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex, OnceLock,
};
use std::thread;

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{Device, SampleFormat, StreamConfig};
use serde::Serialize;

const FFT_SIZE: usize = 2048;
const SPECTRUM_BINS: usize = FFT_SIZE / 2;
const BAND_COUNT: usize = 40;
const MIN_DECIBELS: f32 = -100.0;
const MAX_DECIBELS: f32 = -30.0;
const APP_LOOPBACK_SAMPLE_RATE: u32 = 48_000;
const APP_LOOPBACK_CHANNELS: usize = 2;
const APP_LOOPBACK_BUFFER_HNS: i64 = 200_000; // 20 ms
const APP_SILENCE_CHUNK_FRAMES: usize = 512;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDeviceInfo {
    pub id: String,
    pub label: String,
    pub kind: String, // "system" | "microphone" | "application"
    pub is_default: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveAudioSnapshot {
    pub id: String,
    pub label: String,
    pub kind: String,
    pub sample_rate: u32,
    pub fft_size: u32,
    pub rms: f32,
    pub level: f32,
    pub bands: Vec<f32>,
    pub frequency_data: Vec<u8>,
    pub error: Option<String>,
}

struct SharedCapture {
    info: AudioDeviceInfo,
    sample_rate: u32,
    ring: Mutex<VecDeque<f32>>,
    error: Mutex<Option<String>>,
    stop_flag: Arc<AtomicBool>,
}

struct AudioManager {
    captures: Mutex<HashMap<String, Arc<SharedCapture>>>,
}

impl AudioManager {
    fn new() -> Self {
        Self {
            captures: Mutex::new(HashMap::new()),
        }
    }
}

fn manager() -> &'static AudioManager {
    static MANAGER: OnceLock<AudioManager> = OnceLock::new();
    MANAGER.get_or_init(AudioManager::new)
}

fn device_name(device: &Device) -> String {
    device
        .name()
        .unwrap_or_else(|_| "Неизвестное устройство".to_string())
}

fn make_id(kind: &str, name: &str) -> String {
    format!("{kind}:{name}")
}

fn strip_exe_suffix(exe_name: &str) -> &str {
    let lower = exe_name.to_ascii_lowercase();
    if lower.ends_with(".exe") && exe_name.len() > 4 {
        &exe_name[..exe_name.len() - 4]
    } else {
        exe_name
    }
}

fn truncate_chars(text: &str, max_chars: usize) -> String {
    let mut chars = text.chars();
    let truncated: String = chars.by_ref().take(max_chars).collect();
    if chars.next().is_some() {
        format!("{truncated}…")
    } else {
        truncated
    }
}

fn format_app_label(exe_name: &str, window_title: &str) -> String {
    let app_name = strip_exe_suffix(exe_name).trim();
    let title = window_title.trim();
    if title.is_empty() || title.eq_ignore_ascii_case(app_name) || title.eq_ignore_ascii_case(exe_name) {
        return app_name.to_string();
    }
    format!("{app_name} — {}", truncate_chars(title, 44))
}

fn parse_app_device_id(device_id: &str) -> Result<(u32, String), String> {
    let rest = device_id
        .strip_prefix("app:")
        .ok_or_else(|| format!("Некорректный идентификатор приложения: {device_id}"))?;
    let (pid_str, exe_name) = rest
        .split_once(':')
        .ok_or_else(|| format!("Некорректный формат идентификатора приложения: {device_id}"))?;
    let pid: u32 = pid_str
        .parse()
        .map_err(|_| format!("Некорректный PID процесса в идентификаторе: {device_id}"))?;
    if pid == 0 {
        return Err(format!("PID процесса должен быть больше 0: {device_id}"));
    }
    if exe_name.trim().is_empty() {
        return Err(format!("Отсутствует имя исполняемого файла: {device_id}"));
    }
    Ok((pid, exe_name.to_string()))
}

fn resolve_device(device_id: &str) -> Result<(Device, AudioDeviceInfo), String> {
    let host = cpal::default_host();

    if device_id == "system:default" {
        let device = host
            .default_output_device()
            .ok_or_else(|| "Не найдено устройство вывода по умолчанию (WASAPI Loopback)".to_string())?;
        let name = device_name(&device);
        return Ok((
            device,
            AudioDeviceInfo {
                id: "system:default".to_string(),
                label: format!("Системный звук (по умолчанию: {name})"),
                kind: "system".to_string(),
                is_default: true,
            },
        ));
    }

    if device_id == "mic:default" {
        let device = host
            .default_input_device()
            .ok_or_else(|| "Не найден микрофон / аудиовход по умолчанию".to_string())?;
        let name = device_name(&device);
        return Ok((
            device,
            AudioDeviceInfo {
                id: "mic:default".to_string(),
                label: format!("Микрофон (по умолчанию: {name})"),
                kind: "microphone".to_string(),
                is_default: true,
            },
        ));
    }

    if let Some(target_name) = device_id.strip_prefix("system:") {
        let devices = host
            .output_devices()
            .map_err(|e| format!("Не удалось получить список устройств вывода: {e}"))?;
        for device in devices {
            let name = device_name(&device);
            if name == target_name {
                return Ok((
                    device,
                    AudioDeviceInfo {
                        id: make_id("system", &name),
                        label: format!("Системный звук: {name}"),
                        kind: "system".to_string(),
                        is_default: false,
                    },
                ));
            }
        }
        return Err(format!("Устройство вывода не найдено: {target_name}"));
    }

    if let Some(target_name) = device_id.strip_prefix("mic:") {
        let devices = host
            .input_devices()
            .map_err(|e| format!("Не удалось получить список микрофонов: {e}"))?;
        for device in devices {
            let name = device_name(&device);
            if name == target_name {
                return Ok((
                    device,
                    AudioDeviceInfo {
                        id: make_id("mic", &name),
                        label: format!("Вход: {name}"),
                        kind: "microphone".to_string(),
                        is_default: false,
                    },
                ));
            }
        }
        return Err(format!("Аудиовход не найден: {target_name}"));
    }

    Err(format!("Неизвестный идентификатор аудиоустройства: {device_id}"))
}

fn push_mono_f32(ring: &Mutex<VecDeque<f32>>, data: &[f32], channels: usize) {
    let ch = channels.max(1);
    if let Ok(mut guard) = ring.lock() {
        for frame in data.chunks(ch) {
            let mut sum = 0.0f32;
            for &sample in frame {
                sum += sample;
            }
            guard.push_back(sum / frame.len().max(1) as f32);
        }
        while guard.len() > FFT_SIZE * 2 {
            guard.pop_front();
        }
    }
}

fn push_mono_i16(ring: &Mutex<VecDeque<f32>>, data: &[i16], channels: usize) {
    let ch = channels.max(1);
    if let Ok(mut guard) = ring.lock() {
        for frame in data.chunks(ch) {
            let mut sum = 0.0f32;
            for &sample in frame {
                sum += sample as f32 / 32768.0;
            }
            guard.push_back(sum / frame.len().max(1) as f32);
        }
        while guard.len() > FFT_SIZE * 2 {
            guard.pop_front();
        }
    }
}

fn push_mono_u16(ring: &Mutex<VecDeque<f32>>, data: &[u16], channels: usize) {
    let ch = channels.max(1);
    if let Ok(mut guard) = ring.lock() {
        for frame in data.chunks(ch) {
            let mut sum = 0.0f32;
            for &sample in frame {
                sum += (sample as f32 - 32768.0) / 32768.0;
            }
            guard.push_back(sum / frame.len().max(1) as f32);
        }
        while guard.len() > FFT_SIZE * 2 {
            guard.pop_front();
        }
    }
}

fn push_silence(ring: &Mutex<VecDeque<f32>>, frames: usize) {
    if frames == 0 {
        return;
    }
    if let Ok(mut guard) = ring.lock() {
        let count = frames.min(FFT_SIZE);
        for _ in 0..count {
            guard.push_back(0.0);
        }
        while guard.len() > FFT_SIZE * 2 {
            guard.pop_front();
        }
    }
}

fn compute_fft_magnitudes(samples: &[f32]) -> (Vec<u8>, f32, Vec<f32>, f32) {
    let mut re = [0.0f32; FFT_SIZE];
    let mut im = [0.0f32; FFT_SIZE];

    let len = samples.len().min(FFT_SIZE);
    let offset = FFT_SIZE - len;
    let mut sq_sum = 0.0f32;
    for i in 0..len {
        let s = samples[samples.len() - len + i];
        sq_sum += s * s;
        let window = 0.5 * (1.0 - (2.0 * PI * i as f32 / (FFT_SIZE as f32 - 1.0)).cos());
        re[offset + i] = s * window;
    }
    let rms = if len > 0 {
        (sq_sum / len as f32).sqrt()
    } else {
        0.0
    };

    // Bit-reversal permutation
    let mut j = 0usize;
    for i in 1..FFT_SIZE {
        let mut bit = FFT_SIZE >> 1;
        while (j & bit) != 0 {
            j ^= bit;
            bit >>= 1;
        }
        j ^= bit;
        if i < j {
            re.swap(i, j);
            im.swap(i, j);
        }
    }

    // Cooley-Tukey iterative radix-2 FFT
    let mut size = 2usize;
    while size <= FFT_SIZE {
        let half = size >> 1;
        let angle_step = -2.0 * PI / size as f32;
        for start in (0..FFT_SIZE).step_by(size) {
            for k in 0..half {
                let angle = angle_step * k as f32;
                let wr = angle.cos();
                let wi = angle.sin();
                let tr = wr * re[start + k + half] - wi * im[start + k + half];
                let ti = wr * im[start + k + half] + wi * re[start + k + half];
                re[start + k + half] = re[start + k] - tr;
                im[start + k + half] = im[start + k] - ti;
                re[start + k] += tr;
                im[start + k] += ti;
            }
        }
        size <<= 1;
    }

    let inv_n = 1.0 / FFT_SIZE as f32;
    let range_db = MAX_DECIBELS - MIN_DECIBELS;
    let mut freq_bytes = vec![0u8; SPECTRUM_BINS];
    for i in 0..SPECTRUM_BINS {
        let mag = (re[i] * re[i] + im[i] * im[i]).sqrt() * inv_n;
        let db = if mag > 1e-10 {
            20.0 * mag.log10()
        } else {
            MIN_DECIBELS
        };
        let norm = ((db - MIN_DECIBELS) / range_db).clamp(0.0, 1.0);
        freq_bytes[i] = (norm * 255.0).round() as u8;
    }

    let n = SPECTRUM_BINS.min(80);
    let mut sum = 0.0f32;
    for &b in freq_bytes.iter().take(n) {
        sum += b as f32;
    }
    let level = ((sum / (n as f32 * 255.0)) * 2.4).clamp(0.0, 1.0);

    let mut bands = vec![0.0f32; BAND_COUNT];
    for i in 0..BAND_COUNT {
        let idx = ((i as f32 / BAND_COUNT as f32).powf(1.55) * (SPECTRUM_BINS - 1) as f32) as usize;
        bands[i] = freq_bytes[idx.min(SPECTRUM_BINS - 1)] as f32 / 255.0;
    }

    (freq_bytes, rms, bands, level)
}

#[cfg(target_os = "windows")]
fn utf16_z_to_string(buf: &[u16]) -> String {
    let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    String::from_utf16_lossy(&buf[..end])
}

#[cfg(target_os = "windows")]
fn build_process_map() -> HashMap<u32, (u32, String)> {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };

    let mut map = HashMap::new();
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snapshot == INVALID_HANDLE_VALUE || snapshot.is_null() {
            return map;
        }
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        if Process32FirstW(snapshot, &mut entry) != 0 {
            loop {
                let exe = utf16_z_to_string(&entry.szExeFile);
                map.insert(entry.th32ProcessID, (entry.th32ParentProcessID, exe));
                if Process32NextW(snapshot, &mut entry) == 0 {
                    break;
                }
            }
        }
        CloseHandle(snapshot);
    }
    map
}

#[cfg(target_os = "windows")]
fn is_excluded_shell_exe(exe_name: &str) -> bool {
    const EXCLUDED: &[&str] = &[
        "explorer.exe",
        "textinputhost.exe",
        "applicationframehost.exe",
        "searchhost.exe",
        "shellexperiencehost.exe",
        "startmenuexperiencehost.exe",
        "systemsettings.exe",
        "lockapp.exe",
        "nvidia overlay.exe",
        "widgetservice.exe",
        "searchapp.exe",
    ];
    let lower = exe_name.to_ascii_lowercase();
    EXCLUDED.iter().any(|&item| item == lower)
}

#[cfg(target_os = "windows")]
fn resolve_root_pid(proc_map: &HashMap<u32, (u32, String)>, start_pid: u32, exe_name: &str) -> u32 {
    let mut current = start_pid;
    for _ in 0..16 {
        let Some(&(parent_pid, _)) = proc_map.get(&current) else {
            break;
        };
        if parent_pid == 0 || parent_pid == current {
            break;
        }
        let Some((_, parent_exe)) = proc_map.get(&parent_pid) else {
            break;
        };
        if !parent_exe.eq_ignore_ascii_case(exe_name) {
            break;
        }
        current = parent_pid;
    }
    current
}

#[cfg(target_os = "windows")]
fn list_application_devices() -> Vec<AudioDeviceInfo> {
    use windows_sys::Win32::Foundation::{HWND, LPARAM};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowLongW, GetWindowTextLengthW, GetWindowTextW,
        GetWindowThreadProcessId, IsWindowVisible, GWL_EXSTYLE, WS_EX_TOOLWINDOW,
    };

    struct EnumState {
        self_pid: u32,
        proc_map: HashMap<u32, (u32, String)>,
        apps: HashMap<u32, (String, String)>, // root_pid -> (exe_name, title)
    }

    unsafe extern "system" fn enum_proc(hwnd: HWND, lparam: LPARAM) -> i32 {
        let state = &mut *(lparam as *mut EnumState);
        if IsWindowVisible(hwnd) == 0 {
            return 1;
        }
        let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        if (ex_style & WS_EX_TOOLWINDOW) != 0 {
            return 1;
        }
        let title_len = GetWindowTextLengthW(hwnd);
        if title_len <= 0 {
            return 1;
        }
        let mut buf = vec![0u16; title_len as usize + 1];
        let written = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        if written <= 0 {
            return 1;
        }
        let title = String::from_utf16_lossy(&buf[..written as usize]).trim().to_string();
        if title.is_empty() {
            return 1;
        }

        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == 0 || pid == state.self_pid {
            return 1;
        }

        let Some((_, exe_name)) = state.proc_map.get(&pid) else {
            return 1;
        };
        if is_excluded_shell_exe(exe_name) {
            return 1;
        }

        let root_pid = resolve_root_pid(&state.proc_map, pid, exe_name);
        if root_pid == state.self_pid {
            return 1;
        }
        state.apps.entry(root_pid).or_insert_with(|| (exe_name.clone(), title));
        1
    }

    let mut state = EnumState {
        self_pid: std::process::id(),
        proc_map: build_process_map(),
        apps: HashMap::new(),
    };

    unsafe {
        EnumWindows(Some(enum_proc), &mut state as *mut EnumState as LPARAM);
    }

    let mut list: Vec<AudioDeviceInfo> = state
        .apps
        .into_iter()
        .map(|(root_pid, (exe_name, title))| AudioDeviceInfo {
            id: format!("app:{root_pid}:{exe_name}"),
            label: format_app_label(&exe_name, &title),
            kind: "application".to_string(),
            is_default: false,
        })
        .collect();

    list.sort_by(|a, b| a.label.to_lowercase().cmp(&b.label.to_lowercase()));
    list
}

#[cfg(not(target_os = "windows"))]
fn list_application_devices() -> Vec<AudioDeviceInfo> {
    Vec::new()
}

#[tauri::command]
pub async fn list_audio_devices() -> Result<Vec<AudioDeviceInfo>, String> {
    // Run on a dedicated thread so cpal/WASAPI is never blocked by WebView2's STA COM apartment.
    let result = tauri::async_runtime::spawn_blocking(move || -> Result<Vec<AudioDeviceInfo>, String> {
        let host = cpal::default_host();
        let mut result = Vec::new();
        let mut default_out_name: Option<String> = None;
        let mut default_in_name: Option<String> = None;

        if let Some(default_out) = host.default_output_device() {
            let name = device_name(&default_out);
            default_out_name = Some(name.clone());
            result.push(AudioDeviceInfo {
                id: "system:default".to_string(),
                label: format!("Системный звук (по умолчанию: {name})"),
                kind: "system".to_string(),
                is_default: true,
            });
        }

        if let Some(default_in) = host.default_input_device() {
            let name = device_name(&default_in);
            default_in_name = Some(name.clone());
            result.push(AudioDeviceInfo {
                id: "mic:default".to_string(),
                label: format!("Микрофон (по умолчанию: {name})"),
                kind: "microphone".to_string(),
                is_default: true,
            });
        }

        if let Ok(outputs) = host.output_devices() {
            for device in outputs {
                let name = device_name(&device);
                if default_out_name.as_deref() == Some(name.as_str()) {
                    continue;
                }
                result.push(AudioDeviceInfo {
                    id: make_id("system", &name),
                    label: format!("Системный звук: {name}"),
                    kind: "system".to_string(),
                    is_default: false,
                });
            }
        }

        if let Ok(inputs) = host.input_devices() {
            for device in inputs {
                let name = device_name(&device);
                if default_in_name.as_deref() == Some(name.as_str()) {
                    continue;
                }
                result.push(AudioDeviceInfo {
                    id: make_id("mic", &name),
                    label: format!("Вход: {name}"),
                    kind: "microphone".to_string(),
                    is_default: false,
                });
            }
        }

        result.extend(list_application_devices());
        Ok(result)
    })
    .await
    .map_err(|e| format!("Поток перечисления аудиоустройств завершился аварийно: {e}"))??;
    Ok(result)
}

#[cfg(target_os = "windows")]
fn start_application_capture(device_id: String) -> Result<AudioDeviceInfo, String> {
    use wasapi::{initialize_mta, AudioClient, Direction, SampleType, StreamMode, WaveFormat};

    let (pid, exe_name) = parse_app_device_id(&device_id)?;
    let info = AudioDeviceInfo {
        id: device_id.clone(),
        label: strip_exe_suffix(&exe_name).to_string(),
        kind: "application".to_string(),
        is_default: false,
    };

    let (ready_tx, ready_rx) = std::sync::mpsc::channel::<Result<AudioDeviceInfo, String>>();
    let id_for_thread = device_id.clone();

    thread::spawn(move || {
        // Initialize COM as MTA on this dedicated thread (safe even if already initialized).
        let _ = initialize_mta();

        let mut audio_client = match AudioClient::new_application_loopback_client(pid, true) {
            Ok(client) => client,
            Err(err) => {
                let _ = ready_tx.send(Err(format!(
                    "Не удалось подключиться к звуку приложения «{exe_name}» (PID {pid}): {err}"
                )));
                return;
            }
        };

        // Do NOT call get_mixformat() or get_device_period() on application loopback clients.
        let desired_format = WaveFormat::new(
            32,
            32,
            SampleType::Float,
            APP_LOOPBACK_SAMPLE_RATE as usize,
            APP_LOOPBACK_CHANNELS,
            None,
        );
        let mode = StreamMode::EventsShared {
            autoconvert: true,
            buffer_duration_hns: APP_LOOPBACK_BUFFER_HNS,
        };

        if let Err(err) = audio_client.initialize_client(&desired_format, Direction::Capture, mode, None) {
            let _ = ready_tx.send(Err(format!(
                "Не удалось инициализировать захват приложения «{exe_name}»: {err}"
            )));
            return;
        }

        let h_event = match audio_client.set_get_eventhandle() {
            Ok(handle) => handle,
            Err(err) => {
                let _ = ready_tx.send(Err(format!(
                    "Не удалось создать событие захвата «{exe_name}»: {err}"
                )));
                return;
            }
        };

        let capture_client = match audio_client.get_audiocaptureclient() {
            Ok(client) => client,
            Err(err) => {
                let _ = ready_tx.send(Err(format!(
                    "Не удалось получить клиент захвата «{exe_name}»: {err}"
                )));
                return;
            }
        };

        if let Err(err) = audio_client.start_stream() {
            let _ = ready_tx.send(Err(format!(
                "Не удалось запустить захват приложения «{exe_name}»: {err}"
            )));
            return;
        }

        let stop_flag = Arc::new(AtomicBool::new(false));
        let capture = Arc::new(SharedCapture {
            info: info.clone(),
            sample_rate: APP_LOOPBACK_SAMPLE_RATE,
            ring: Mutex::new(VecDeque::with_capacity(FFT_SIZE * 2)),
            error: Mutex::new(None),
            stop_flag: stop_flag.clone(),
        });

        if let Ok(mut captures) = manager().captures.lock() {
            captures.insert(id_for_thread.clone(), capture.clone());
        }
        let _ = ready_tx.send(Ok(info));

        let blockalign = APP_LOOPBACK_CHANNELS * 4; // stereo f32 = 8 bytes/frame
        let mut byte_buf = vec![0u8; blockalign * FFT_SIZE];
        let mut f32_buf = Vec::<f32>::with_capacity(FFT_SIZE * APP_LOOPBACK_CHANNELS);

        while !stop_flag.load(Ordering::Relaxed) {
            if h_event.wait_for_event(50).is_err() {
                // Process loopback sends no packets during silence; feed zeros so meters decay smoothly.
                push_silence(&capture.ring, APP_SILENCE_CHUNK_FRAMES);
                continue;
            }

            loop {
                if stop_flag.load(Ordering::Relaxed) {
                    break;
                }
                let next_frames = match capture_client.get_next_packet_size() {
                    Ok(Some(frames)) if frames > 0 => frames as usize,
                    Ok(_) => break,
                    Err(err) => {
                        if let Ok(mut guard) = capture.error.lock() {
                            *guard = Some(format!("Ошибка захвата приложения: {err}"));
                        }
                        stop_flag.store(true, Ordering::Relaxed);
                        break;
                    }
                };

                let needed_bytes = next_frames * blockalign;
                if byte_buf.len() < needed_bytes {
                    byte_buf.resize(needed_bytes, 0);
                }

                match capture_client.read_from_device(&mut byte_buf[..needed_bytes]) {
                    Ok((frames_read, buffer_info)) => {
                        let frames = frames_read as usize;
                        if frames == 0 {
                            break;
                        }
                        if buffer_info.flags.silent {
                            push_silence(&capture.ring, frames);
                        } else {
                            let valid_bytes = (frames * blockalign).min(needed_bytes);
                            f32_buf.clear();
                            for chunk in byte_buf[..valid_bytes].chunks_exact(4) {
                                f32_buf.push(f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]));
                            }
                            push_mono_f32(&capture.ring, &f32_buf, APP_LOOPBACK_CHANNELS);
                        }
                    }
                    Err(err) => {
                        if let Ok(mut guard) = capture.error.lock() {
                            *guard = Some(format!("Ошибка чтения аудио приложения: {err}"));
                        }
                        stop_flag.store(true, Ordering::Relaxed);
                        break;
                    }
                }
            }
        }

        let _ = audio_client.stop_stream();
        drop(capture_client);
        drop(audio_client);

        if let Ok(mut captures) = manager().captures.lock() {
            if let Some(current) = captures.get(&id_for_thread) {
                if Arc::ptr_eq(current, &capture) {
                    captures.remove(&id_for_thread);
                }
            }
        }
    });

    ready_rx
        .recv()
        .map_err(|_| "Поток захвата приложения завершился без ответа".to_string())?
}

#[cfg(not(target_os = "windows"))]
fn start_application_capture(_device_id: String) -> Result<AudioDeviceInfo, String> {
    Err("Захват звука отдельного приложения поддерживается только на Windows 11".to_string())
}

#[tauri::command]
pub async fn start_audio_capture(device_id: String) -> Result<AudioDeviceInfo, String> {
    {
        let captures = manager().captures.lock().map_err(|_| "Audio lock poisoned")?;
        if let Some(existing) = captures.get(&device_id) {
            if !existing.stop_flag.load(Ordering::Relaxed) {
                return Ok(existing.info.clone());
            }
        }
    }

    if device_id.starts_with("app:") {
        return start_application_capture(device_id);
    }

    // Perform device resolution and stream creation on a dedicated thread to avoid STA COM conflicts.
    let (ready_tx, ready_rx) = std::sync::mpsc::channel::<Result<AudioDeviceInfo, String>>();
    let id_for_thread = device_id.clone();

    thread::spawn(move || {
        let resolved = resolve_device(&id_for_thread);
        let (device, info) = match resolved {
            Ok(pair) => pair,
            Err(err) => {
                let _ = ready_tx.send(Err(err));
                return;
            }
        };

        let config_res: Result<(u32, StreamConfig, SampleFormat), String> = if info.kind == "system" {
            device
                .default_output_config()
                .map(|supported| (supported.sample_rate().0, supported.clone().into(), supported.sample_format()))
                .map_err(|e| format!("Не удалось получить формат системного выхода: {e}"))
        } else {
            device
                .default_input_config()
                .map(|supported| (supported.sample_rate().0, supported.clone().into(), supported.sample_format()))
                .map_err(|e| format!("Не удалось получить формат микрофона: {e}"))
        };

        let (sample_rate, config, sample_format) = match config_res {
            Ok(cfg) => cfg,
            Err(err) => {
                let _ = ready_tx.send(Err(err));
                return;
            }
        };

        let stop_flag = Arc::new(AtomicBool::new(false));
        let capture = Arc::new(SharedCapture {
            info: info.clone(),
            sample_rate,
            ring: Mutex::new(VecDeque::with_capacity(FFT_SIZE * 2)),
            error: Mutex::new(None),
            stop_flag: stop_flag.clone(),
        });

        let channels = config.channels as usize;
        let err_capture = capture.clone();
        let err_fn = move |err: cpal::StreamError| {
            if let Ok(mut guard) = err_capture.error.lock() {
                *guard = Some(format!("Ошибка аудиопотока: {err}"));
            }
        };

        let stream_result = match sample_format {
            SampleFormat::F32 => {
                let c = capture.clone();
                device.build_input_stream(
                    &config,
                    move |data: &[f32], _| push_mono_f32(&c.ring, data, channels),
                    err_fn,
                    None,
                )
            }
            SampleFormat::I16 => {
                let c = capture.clone();
                device.build_input_stream(
                    &config,
                    move |data: &[i16], _| push_mono_i16(&c.ring, data, channels),
                    err_fn,
                    None,
                )
            }
            SampleFormat::U16 => {
                let c = capture.clone();
                device.build_input_stream(
                    &config,
                    move |data: &[u16], _| push_mono_u16(&c.ring, data, channels),
                    err_fn,
                    None,
                )
            }
            _other => Err(cpal::BuildStreamError::StreamConfigNotSupported),
        };

        let stream = match stream_result {
            Ok(stream) => stream,
            Err(err) => {
                let _ = ready_tx.send(Err(format!("Не удалось открыть аудиопоток: {err}")));
                return;
            }
        };

        if let Err(err) = stream.play() {
            let _ = ready_tx.send(Err(format!("Не удалось запустить аудиопоток: {err}")));
            return;
        }

        if let Ok(mut captures) = manager().captures.lock() {
            captures.insert(id_for_thread.clone(), capture.clone());
        }
        let _ = ready_tx.send(Ok(info));

        while !stop_flag.load(Ordering::Relaxed) {
            thread::sleep(std::time::Duration::from_millis(50));
        }

        drop(stream);
        if let Ok(mut captures) = manager().captures.lock() {
            if let Some(current) = captures.get(&id_for_thread) {
                if Arc::ptr_eq(current, &capture) {
                    captures.remove(&id_for_thread);
                }
            }
        }
    });

    ready_rx
        .recv()
        .map_err(|_| "Поток захвата аудио завершился без ответа".to_string())?
}

#[tauri::command]
pub fn stop_audio_capture(device_id: String) -> Result<(), String> {
    let mut captures = manager().captures.lock().map_err(|_| "Audio lock poisoned")?;
    if let Some(capture) = captures.remove(&device_id) {
        capture.stop_flag.store(true, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
pub fn get_audio_snapshots() -> Vec<LiveAudioSnapshot> {
    let captures: Vec<Arc<SharedCapture>> = manager()
        .captures
        .lock()
        .map(|map| map.values().cloned().collect())
        .unwrap_or_default();

    let mut out = Vec::with_capacity(captures.len());
    for capture in captures {
        let samples: Vec<f32> = capture
            .ring
            .lock()
            .map(|guard| {
                let take = guard.len().min(FFT_SIZE);
                guard.iter().skip(guard.len() - take).copied().collect()
            })
            .unwrap_or_default();
        let (frequency_data, rms, bands, level) = compute_fft_magnitudes(&samples);
        let error = capture.error.lock().ok().and_then(|g| g.clone());
        out.push(LiveAudioSnapshot {
            id: capture.info.id.clone(),
            label: capture.info.label.clone(),
            kind: capture.info.kind.clone(),
            sample_rate: capture.sample_rate,
            fft_size: FFT_SIZE as u32,
            rms,
            level,
            bands,
            frequency_data,
            error,
        });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn parses_app_device_ids() {
        assert_eq!(
            parse_app_device_id("app:1234:Bitwig Studio.exe").unwrap(),
            (1234, "Bitwig Studio.exe".to_string())
        );
        assert!(parse_app_device_id("app:0:test.exe").is_err());
        assert!(parse_app_device_id("app:abc:test.exe").is_err());
        assert!(parse_app_device_id("app:1234:").is_err());
        assert!(parse_app_device_id("system:default").is_err());
    }

    #[test]
    fn lists_windows_audio_devices() {
        let devices = tauri::async_runtime::block_on(list_audio_devices())
            .expect("list_audio_devices failed");
        println!("FOUND {} DEVICES:", devices.len());
        let mut sys_names = HashSet::new();
        let mut mic_names = HashSet::new();
        let mut app_count = 0usize;
        for d in &devices {
            println!("  - [{}] {} (id={}, default={})", d.kind, d.label, d.id, d.is_default);
            if d.kind == "system" {
                let raw = d
                    .label
                    .strip_prefix("Системный звук (по умолчанию: ")
                    .and_then(|s| s.strip_suffix(')'))
                    .or_else(|| d.label.strip_prefix("Системный звук: "))
                    .unwrap_or(&d.label);
                assert!(sys_names.insert(raw.to_string()), "Duplicate system device: {raw}");
            } else if d.kind == "microphone" {
                let raw = d
                    .label
                    .strip_prefix("Микрофон (по умолчанию: ")
                    .and_then(|s| s.strip_suffix(')'))
                    .or_else(|| d.label.strip_prefix("Вход: "))
                    .unwrap_or(&d.label);
                assert!(mic_names.insert(raw.to_string()), "Duplicate mic device: {raw}");
            } else if d.kind == "application" {
                app_count += 1;
            }
        }
        println!("APPLICATIONS COUNT: {app_count}");
        assert!(!devices.is_empty(), "Expected at least one Windows audio device");
    }
}
