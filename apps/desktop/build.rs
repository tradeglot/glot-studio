// Lists the app's own commands, so each one is refused unless a capability names it (src/main.rs
// grants them to the Studio's origin only).
fn main() {
    println!("cargo:rerun-if-env-changed=GLOT_STUDIO_URL");
    let commands = &[
        "sign_in",
        "project_load",
        "project_write",
        "project_remove",
        "project_show",
        "notify",
        "open_in_browser",
    ];
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(commands)),
    )
    .expect("tauri build script");
}
