// Axion for Windows — Rust + Site (Tauri 2). Janela nativa (Mica/Acrylic) que
// carrega o site do Axion; o motor (axiond + llama.cpp) roda no WSL2.
use serde::{Deserialize, Serialize};
use std::fs;
use std::net::TcpStream;
use std::path::PathBuf;
use std::process::Command;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

#[derive(Serialize, Deserialize, Clone)]
pub struct Config {
    pub url: String,
    pub distro: String,
    pub glass: String,
    pub start_daemon: bool,
}

impl Default for Config {
    fn default() -> Self {
        Self { url: "http://127.0.0.1:3001".into(), distro: "Ubuntu".into(), glass: "mica".into(), start_daemon: true }
    }
}

fn config_path(app: &AppHandle) -> PathBuf {
    let dir = app.path().app_config_dir().unwrap_or_else(|_| PathBuf::from("."));
    let _ = fs::create_dir_all(&dir);
    dir.join("config.json")
}

fn load(app: &AppHandle) -> Config {
    fs::read_to_string(config_path(app)).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

#[tauri::command]
fn get_config(app: AppHandle) -> Config { load(&app) }

#[tauri::command]
fn set_config(app: AppHandle, cfg: Config) -> Result<(), String> {
    let path = config_path(&app);
    serde_json::to_string_pretty(&cfg).map_err(|e| e.to_string()).and_then(|s| fs::write(path, s).map_err(|e| e.to_string()))
}

/// o daemon está no ar? (TCP no host:porta — sem HTTP, sem deps)
#[tauri::command]
fn probe(url: String) -> bool {
    let hp = url.trim().trim_start_matches("http://").trim_start_matches("https://").trim_end_matches('/').split('/').next().unwrap_or("").to_string();
    let (host, port) = match hp.rsplit_once(':') { Some((h, p)) => (h.to_string(), p.parse::<u16>().unwrap_or(80)), None => (hp, 80) };
    TcpStream::connect((host.as_str(), port)).is_ok()
}

fn wsl(app: &AppHandle, script: &str) -> Result<String, String> {
    let cfg = load(app);
    let out = Command::new("wsl.exe").args(["-d", &cfg.distro, "--", "bash", "-lc", script]).output().map_err(|e| format!("WSL indisponível: {e}"))?;
    if out.status.success() { Ok(String::from_utf8_lossy(&out.stdout).to_string()) } else { Err(String::from_utf8_lossy(&out.stderr).to_string()) }
}

#[tauri::command]
fn wsl_start(app: AppHandle) -> Result<String, String> {
    wsl(&app, "cd ~/axion-src 2>/dev/null || cd ~/Axion; mkdir -p ~/Axion; (setsid nohup bash start.sh --run > ~/Axion/axiond.log 2>&1 < /dev/null &) ; sleep 2; tail -n 5 ~/Axion/axiond.log 2>/dev/null || true")
}

#[tauri::command]
fn wsl_stop(app: AppHandle) -> Result<String, String> { wsl(&app, "pkill -f 'axiond --port' 2>/dev/null; echo parado") }

#[tauri::command]
fn open_external(app: AppHandle, url: String) -> Result<(), String> {
    use tauri_plugin_shell::ShellExt;
    app.shell().open(url, None).map_err(|e| e.to_string())
}

fn apply_glass(window: &tauri::WebviewWindow, mode: &str) {
    #[cfg(target_os = "windows")]
    {
        let _ = match mode {
            "mica" => window_vibrancy::apply_mica(window, None).or_else(|_| window_vibrancy::apply_acrylic(window, Some((18, 18, 24, 150)))),
            "acrylic" => window_vibrancy::apply_acrylic(window, Some((18, 18, 24, 150))),
            "blur" => window_vibrancy::apply_blur(window, Some((18, 18, 24, 190))),
            _ => Ok(()),
        };
    }
    #[cfg(not(target_os = "windows"))]
    { let _ = (window, mode); }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![get_config, set_config, probe, wsl_start, wsl_stop, open_external])
        .setup(|app| {
            let cfg = load(app.handle());
            let win = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Axion").inner_size(1280.0, 860.0).min_inner_size(900.0, 600.0).center().decorations(true).transparent(true).build()?;
            apply_glass(&win, &cfg.glass);

            let show = MenuItem::with_id(app, "show", "Mostrar o Axion", true, None::<&str>)?;
            let restart = MenuItem::with_id(app, "restart", "Reiniciar o daemon (WSL)", true, None::<&str>)?;
            let stop = MenuItem::with_id(app, "stop", "Parar o daemon", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Sair", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &restart, &stop, &quit])?;
            TrayIconBuilder::new().icon(app.default_window_icon().unwrap().clone()).menu(&menu).tooltip("Axion")
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => { if let Some(w) = app.get_webview_window("main") { let _ = w.show(); let _ = w.set_focus(); } }
                    "restart" => { let _ = wsl_start(app.clone()); }
                    "stop" => { let _ = wsl_stop(app.clone()); }
                    "quit" => app.exit(0),
                    _ => {}
                }).build(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("erro ao subir o Axion");
}
