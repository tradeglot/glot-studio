// Glot Studio desktop app: one window with the hosted Studio in the system's web view, plus the few
// things a web page cannot do: project files in a folder on this computer, sign-in through the
// person's own browser, system notifications, downloads to the Downloads folder.
//
// Trust: the page may call only the commands in `COMMANDS`, and only from the Studio's own origin
// (`studio_capability`). Every other address opens in the person's browser, never in this window.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod links;
mod project;
mod sign_in;

use std::path::PathBuf;

use tauri::ipc::CapabilityBuilder;
use tauri::webview::{DownloadEvent, NewWindowResponse};
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;

/// The Studio this app shows. A self-hosted Studio: build with GLOT_STUDIO_URL set to its address.
const STUDIO_URL: &str = match option_env!("GLOT_STUDIO_URL") {
    Some(url) => url,
    None => "https://studio-preview.tradeglot.com/",
};
/// Where people sign in (TradeGlot ID).
const SIGN_IN_URL: &str = "https://id.tradeglot.com/desktop/sign-in";
const WINDOW: &str = "main";

const COMMANDS: [&str; 7] = [
    "allow-sign-in",
    "allow-project-load",
    "allow-project-write",
    "allow-project-remove",
    "allow-project-show",
    "allow-notify",
    "allow-open-in-browser",
];

type Answer<T> = Result<T, String>;

fn text(e: impl std::fmt::Display) -> String {
    e.to_string()
}

fn focus(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(WINDOW) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// Opens the browser, waits for the person's answer there, and gives the page the one-use code.
#[tauri::command]
async fn sign_in(app: AppHandle, lang: String) -> Answer<sign_in::SignedIn> {
    let attempt = sign_in::Attempt::start(&lang).map_err(text)?;
    app.opener()
        .open_url(attempt.url(SIGN_IN_URL), None::<&str>)
        .map_err(text)?;
    let done = tauri::async_runtime::spawn_blocking(move || attempt.wait())
        .await
        .map_err(text)?;
    focus(&app);
    done
}

#[tauri::command]
async fn project_load(project: String) -> Answer<project::Loaded> {
    project::Project::open(&project)?.load().map_err(text)
}

#[tauri::command]
async fn project_write(project: String, path: String, content: String) -> Answer<()> {
    project::Project::open(&project)?.write(&path, &content)
}

#[tauri::command]
async fn project_remove(project: String, path: String) -> Answer<()> {
    project::Project::open(&project)?.remove(&path)
}

/// Shows the project folder in Finder, Explorer or the Linux file manager.
#[tauri::command]
async fn project_show(app: AppHandle, project: String) -> Answer<()> {
    let dir = project::Project::open(&project)?;
    app.opener()
        .open_path(dir.root().to_string_lossy(), None::<&str>)
        .map_err(text)
}

#[tauri::command]
async fn notify(app: AppHandle, title: String, body: String) -> Answer<()> {
    let clip = |s: String, n: usize| s.chars().take(n).collect::<String>();
    app.notification()
        .builder()
        .title(clip(title, 120))
        .body(clip(body, 400))
        .show()
        .map_err(text)
}

/// The Studio in the person's own browser, for what the web view cannot do, such as passkeys.
#[tauri::command]
async fn open_in_browser(app: AppHandle) -> Answer<()> {
    app.opener().open_url(STUDIO_URL, None::<&str>).map_err(text)
}

/// The commands above, for pages of the Studio's origin in the main window and nobody else.
fn studio_capability(studio: &Url) -> CapabilityBuilder {
    let mut cap = CapabilityBuilder::new("studio")
        .local(false)
        .window(WINDOW)
        .remote(format!("{}/*", studio.origin().ascii_serialization()));
    for command in COMMANDS {
        cap = cap.permission(command);
    }
    cap
}

/// `name` in the Downloads folder, with " (2)" and so on when it is taken.
fn download_path(dir: PathBuf, suggested: &std::path::Path) -> PathBuf {
    let name = suggested.file_name().map_or("download".into(), PathBuf::from);
    let stem = name.file_stem().unwrap_or_default().to_string_lossy().into_owned();
    let ext = name.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
    let mut path = dir.join(&name);
    let mut n = 2;
    while path.exists() {
        path = dir.join(format!("{stem} ({n}){ext}"));
        n += 1;
    }
    path
}

fn open_window(app: &tauri::App) -> tauri::Result<()> {
    let studio: Url = STUDIO_URL.parse().expect("GLOT_STUDIO_URL is not an address");
    app.add_capability(studio_capability(&studio))?;
    let facts = serde_json::json!({
        "studio": studio.as_str(),
        "version": app.package_info().version.to_string(),
        "os": std::env::consts::OS,
        "folder": project::base_dir().map(|p| p.display().to_string()).unwrap_or_default(),
    });
    let (nav, popup) = (app.handle().clone(), app.handle().clone());
    let home = studio.clone();
    WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::App("index.html".into()))
        .title("Glot Studio")
        .inner_size(1440.0, 900.0)
        .min_inner_size(720.0, 520.0)
        .initialization_script(format!(
            "Object.defineProperty(window, '__GLOT_DESKTOP__', {{ value: Object.freeze({facts}) }});"
        ))
        .on_navigation(move |url| match links::target(url, &home) {
            links::Target::Here => true,
            links::Target::Browser => {
                let _ = nav.opener().open_url(url.as_str(), None::<&str>);
                false
            }
            links::Target::Nowhere => false,
        })
        .on_new_window(move |url, _| {
            if links::opens_outside(&url) {
                let _ = popup.opener().open_url(url.as_str(), None::<&str>);
            }
            NewWindowResponse::Deny
        })
        .on_download(|_, event| {
            if let DownloadEvent::Requested { destination, .. } = event {
                if let Some(dir) = dirs::download_dir() {
                    *destination = download_path(dir, destination);
                }
            }
            true
        })
        .build()?;
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| focus(app)))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            sign_in,
            project_load,
            project_write,
            project_remove,
            project_show,
            notify,
            open_in_browser
        ])
        .setup(|app| Ok(open_window(app)?))
        .run(tauri::generate_context!())
        .expect("Glot Studio could not start");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn downloads_never_overwrite() {
        let dir = tempfile::tempdir().unwrap();
        let at = |n: &str| dir.path().join(n);
        let name = std::path::Path::new("/elsewhere/report.html");
        assert_eq!(download_path(dir.path().into(), name), at("report.html"));
        std::fs::write(at("report.html"), "x").unwrap();
        assert_eq!(download_path(dir.path().into(), name), at("report (2).html"));
    }
}
