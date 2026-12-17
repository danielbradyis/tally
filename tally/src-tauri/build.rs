fn main() {
  // Tally's own commands need a permission each (capabilities/default.json), so only the main
  // window's own page can call them (as Gloss, audit H5).
  tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
    "ready",
    "open_dialog",
    "save_dialog",
    "read_file",
    "write_file",
    "ask",
    "set_title",
    "close_app",
    "seal_key_status",
    "seal_key_create",
    "seal_join_request",
    "seal_sign",
    "seal_key_rotate",
    "seal_key_import_list",
    "entry_session_start",
    "entry_session_end",
    "entry_session_touch",
    "project_folder_choose",
    "trail_read",
    "trail_append",
    "tsa_request",
    "trust_list_fetch",
    "seal_net_consents",
    "seal_net_revoke",
    "project_open",
    "project_save_as",
    "project_save",
    "project_export",
    "project_close",
  ])))
  .expect("failed to run the Tauri build script");
}
