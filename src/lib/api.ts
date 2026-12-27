import { invoke } from "@tauri-apps/api/core";
import type {
  AptUpdateSummary,
  AudioOverview,
  AudioStudioSnapshot,
  AutostartEntry,
  BackdropMode,
  BackgroundAppItem,
  BluetoothOverview,
  CleanCategory,
  ColorGradeParams,
  DefaultAppsOverview,
  DirListing,
  DiscoveredPrinter,
  DiskScanResult,
  DisplayLayoutApply,
  DisplayOverview,
  DriveInfo,
  DuplicateReport,
  FilePreview,
  GtkThemeSettings,
  HudStatus,
  HudWindowKind,
  InputSettingsOverview,
  InstalledApp,
  IslandConfig,
  KeyboardBacklightConfig,
  LinuxPerfConfig,
  LinuxPerfTelemetry,
  LockPublicState,
  MiniTelemetry,
  NetworkAdvancedOverview,
  OpenWindowItem,
  PerfScenario,
  PinnedAppItem,
  PrintersOverview,
  QuickAccessItem,
  SearchHit,
  SecurityOverview,
  SystemSnapshot,
  TabLinkItem,
  ThermalPolicy,
  TimeAndSystemAbout,
  UfwRuleRequest,
  UfwStatus,
  WifiOverview,
  WorkspaceInfo,
} from "./types";

export const api = {
  // Explorer
  getDrives: () => invoke<DriveInfo[]>("cmd_get_drives"),
  getQuickAccess: () => invoke<QuickAccessItem[]>("cmd_get_quick_access"),
  listDirectory: (path: string, showHidden: boolean) =>
    invoke<DirListing>("cmd_list_directory", { path, showHidden }),
  previewFile: (path: string) => invoke<FilePreview>("cmd_preview_file", { path }),
  fuzzySearch: (root: string, query: string, maxResults = 50) =>
    invoke<SearchHit[]>("cmd_fuzzy_search", { root, query, maxResults }),
  folderSize: (path: string) => invoke<[number, number]>("cmd_folder_size", { path }),
  createFolder: (parent: string, name: string) =>
    invoke<string>("cmd_create_folder", { parent, name }),
  renameItem: (path: string, newName: string) =>
    invoke<string>("cmd_rename_item", { path, newName }),
  deleteToTrash: (paths: string[]) => invoke<number>("cmd_delete_to_trash", { paths }),
  openItem: (path: string) => invoke<void>("cmd_open_item", { path }),
  revealInExplorer: (path: string) => invoke<void>("cmd_reveal_in_explorer", { path }),

  // Task Manager
  getSystemSnapshot: () => invoke<SystemSnapshot>("cmd_system_snapshot"),
  getMiniTelemetry: () => invoke<MiniTelemetry>("cmd_mini_telemetry"),
  killProcess: (pid: number) => invoke<boolean>("cmd_kill_process", { pid }),
  setPriority: (pid: number, level: string) =>
    invoke<void>("cmd_set_priority", { pid, level }),

  // Disk Analyzer & Cleaner
  scanDisk: (rootPath: string) => invoke<DiskScanResult>("cmd_scan_disk", { rootPath }),
  cancelDiskScan: () => invoke<void>("cmd_cancel_disk_scan"),
  findDuplicates: (rootPath: string, minSizeBytes = 512 * 1024) =>
    invoke<DuplicateReport>("cmd_find_duplicates", { rootPath, minSizeBytes }),
  scanTempClean: () => invoke<CleanCategory[]>("cmd_scan_temp_clean"),

  // Zen Notch Desktop Shell
  revealHud: () => invoke<void>("cmd_reveal_hud"),
  toggleNotchDrawer: () => invoke<boolean>("cmd_toggle_notch_drawer"),
  hideNotchDrawer: () => invoke<void>("cmd_hide_notch_drawer"),
  getWorkspaces: () => invoke<WorkspaceInfo>("cmd_get_workspaces"),
  switchWorkspace: (index: number) => invoke<void>("cmd_switch_workspace", { index }),

  // Universal Debian Performance
  togglePerfBento: () => invoke<boolean>("cmd_toggle_perf_bento"),
  hidePerfBento: () => invoke<void>("cmd_hide_perf_bento"),
  perfGetConfig: () => invoke<LinuxPerfConfig>("cmd_perf_get_config"),
  perfGetTelemetry: () => invoke<LinuxPerfTelemetry>("cmd_perf_get_telemetry"),
  perfApplyScenario: (scenarioId: string) =>
    invoke<LinuxPerfConfig>("cmd_perf_apply_scenario", { scenarioId }),
  perfSetPowerProfile: (profile: number) =>
    invoke<LinuxPerfConfig>("cmd_perf_set_power_profile", { profile }),
  perfSetPowerTuning: (
    governor: string,
    turboBoost: boolean,
    maxCpuPct: number,
    batteryLimit: number
  ) =>
    invoke<LinuxPerfConfig>("cmd_perf_set_power_tuning", {
      governor,
      turboBoost,
      maxCpuPct,
      batteryLimit,
    }),
  perfSetThermalPolicy: (policy: ThermalPolicy) =>
    invoke<LinuxPerfConfig>("cmd_perf_set_thermal_policy", { policy }),
  perfSetRefreshRate: (hz: number) => invoke<number>("cmd_perf_set_refresh_rate", { hz }),
  perfApplyColorGrade: (params: ColorGradeParams) =>
    invoke<LinuxPerfConfig>("cmd_perf_apply_color_grade", { params }),
  perfResetColorGrade: () => invoke<LinuxPerfConfig>("cmd_perf_reset_color_grade"),
  perfApplyKeyboard: (kb: KeyboardBacklightConfig) =>
    invoke<LinuxPerfConfig>("cmd_perf_apply_keyboard", { kb }),
  perfOpenScenarioTabs: (scenarioId: string) =>
    invoke<number>("cmd_perf_open_scenario_tabs", { scenarioId }),
  perfSaveAutomation: (
    scenarioId: string,
    autoOpenTabs: boolean,
    tabs: TabLinkItem[],
    autoSwitchGames: boolean,
    restoreAfterGame: boolean,
    gameProcesses: string[]
  ) =>
    invoke<LinuxPerfConfig>("cmd_perf_save_automation", {
      scenarioId,
      autoOpenTabs,
      tabs,
      autoSwitchGames,
      restoreAfterGame,
      gameProcesses,
    }),
  perfUpsertScenario: (scenario: PerfScenario) =>
    invoke<LinuxPerfConfig>("cmd_perf_upsert_scenario", { scenario }),
  perfDeleteScenario: (id: string) => invoke<LinuxPerfConfig>("cmd_perf_delete_scenario", { id }),

  // PipeWire / PulseAudio Studio
  audioStudioSnapshot: () => invoke<AudioStudioSnapshot>("cmd_audio_studio_snapshot"),
  audioSetBalance: (balance: number) => invoke<void>("cmd_audio_set_balance", { balance }),
  audioSetMic: (volume?: number, mute?: boolean) =>
    invoke<void>("cmd_audio_set_mic", { volume: volume ?? null, mute: mute ?? null }),
  audioSetAppSession: (pid: number, volume?: number, mute?: boolean) =>
    invoke<void>("cmd_audio_set_app_session", {
      pid,
      volume: volume ?? null,
      mute: mute ?? null,
    }),
  audioApplyEq: (preset: string, bandsDb: number[]) =>
    invoke<boolean>("cmd_audio_apply_eq", { preset, bandsDb }),
  audioOpenMixer: () => invoke<void>("cmd_audio_open_mixer"),
  audioOpenEq: () => invoke<void>("cmd_audio_open_eq"),

  // Dedicated Separate Flyouts (Wi-Fi ONLY & Audio ONLY)
  toggleWifiFlyout: () => invoke<boolean>("cmd_toggle_wifi_flyout"),
  hideWifiFlyout: () => invoke<void>("cmd_hide_wifi_flyout"),
  toggleAudioFlyout: () => invoke<boolean>("cmd_toggle_audio_flyout"),
  hideAudioFlyout: () => invoke<void>("cmd_hide_audio_flyout"),
  toggleCalendarFlyout: () => invoke<boolean>("cmd_toggle_calendar_flyout"),
  hideCalendarFlyout: () => invoke<void>("cmd_hide_calendar_flyout"),
  openQuickFlyout: (tab: "wifi" | "audio") => invoke<boolean>("cmd_open_quick_flyout", { tab }),
  hideQuickFlyout: () => invoke<void>("cmd_hide_quick_flyout"),
  getWifiOverview: (rescan = false) => invoke<WifiOverview>("cmd_get_wifi_overview", { rescan }),
  connectWifi: (ssid: string, password?: string, open = false) =>
    invoke<string>("cmd_connect_wifi", { ssid, password: password ?? null, open }),
  disconnectWifi: () => invoke<void>("cmd_disconnect_wifi"),
  getAudioOverview: (includeBrightness = false) =>
    invoke<AudioOverview>("cmd_get_audio_overview", { includeBrightness }),
  setMasterVolume: (percent: number) => invoke<number>("cmd_set_master_volume", { percent }),
  setMasterMute: (mute: boolean) => invoke<boolean>("cmd_set_master_mute", { mute }),
  setDefaultAudioDevice: (deviceId: string) =>
    invoke<void>("cmd_set_default_audio_device", { deviceId }),
  setBrightness: (percent: number) => invoke<number>("cmd_set_brightness", { percent }),

  // Lock Curtain (PAM / Custom Password)
  openLockCurtain: () => invoke<void>("cmd_open_lock_curtain"),
  unlockCurtain: (pin?: string) => invoke<boolean>("cmd_unlock_curtain", { pin: pin ?? "" }),
  getLockState: () => invoke<LockPublicState>("cmd_get_lock_state"),
  saveLockSettings: (displayName: string, showOnStartup: boolean, idleMinutes: number) =>
    invoke<LockPublicState>("cmd_save_lock_settings", {
      displayName,
      showOnStartup,
      idleMinutes,
    }),
  setLockPin: (newPin: string) => invoke<LockPublicState>("cmd_set_lock_pin", { newPin }),
  setLockAuthMode: (mode: "system" | "custom") =>
    invoke<LockPublicState>("cmd_set_lock_auth_mode", { mode }),
  syncLockWallpaper: () => invoke<string>("cmd_sync_lock_wallpaper"),

  // Spotlight, Pinned Apps & Background Tray
  hideSpotlight: () => invoke<void>("cmd_hide_spotlight"),
  getIslandConfig: () => invoke<IslandConfig>("cmd_get_island_config"),
  saveIslandConfig: (config: IslandConfig) =>
    invoke<IslandConfig>("cmd_save_island_config", { config }),
  listPinnedApps: (forceRescan = false) =>
    invoke<PinnedAppItem[]>("cmd_list_pinned_apps", { forceRescan }),
  listBackgroundApps: () => invoke<BackgroundAppItem[]>("cmd_list_background_apps"),
  quitBackgroundApp: (exeName: string) =>
    invoke<number>("cmd_quit_background_app", { exeName }),
  openNativeTray: () => invoke<void>("cmd_open_native_tray"),
  toggleTrayOverflow: () => invoke<boolean>("cmd_toggle_tray_overflow"),
  hideTrayOverflow: () => invoke<void>("cmd_hide_tray_overflow"),
  collapseIsland: () => invoke<void>("cmd_collapse_island"),
  quickFileSearch: (query: string) => invoke<SearchHit[]>("cmd_quick_file_search", { query }),

  // Shell & System
  setBackdrop: (mode: BackdropMode) => invoke<string>("cmd_set_backdrop", { mode }),
  toggleHud: (kind: HudWindowKind) => invoke<boolean>("cmd_toggle_hud", { kind }),
  setDesktopBundle: (enable: boolean) => invoke<boolean>("cmd_set_desktop_bundle", { enable }),
  applySilkWallpaper: () => invoke<string>("cmd_apply_silk_wallpaper"),
  setAutostart: (enable: boolean) => invoke<boolean>("cmd_set_autostart", { enable }),
  getHudStatus: () => invoke<HudStatus>("cmd_get_hud_status"),
  focusMainModule: (module: string) => invoke<void>("cmd_focus_main_module", { module }),
  listInstalledApps: () => invoke<InstalledApp[]>("cmd_list_installed_apps"),
  listOpenWindows: () => invoke<OpenWindowItem[]>("cmd_list_open_windows"),
  activateWindow: (hwnd: number) => invoke<void>("cmd_activate_window", { hwnd }),
  systemPower: (action: string) => invoke<void>("cmd_system_power", { action }),
  launchTarget: (target: string) => invoke<void>("cmd_launch_target", { target }),
  quitApp: () => invoke<void>("cmd_quit_app"),

  // Standalone Debian System Settings (Zero GNOME/KDE)
  // 1. Displays & Multi-Monitor
  displaysOverview: () => invoke<DisplayOverview>("cmd_displays_overview"),
  displaysApply: (layout: DisplayLayoutApply, persistImmediately = false) =>
    invoke<DisplayOverview>("cmd_displays_apply", { layout, persistImmediately }),
  displaysConfirm: (layout?: DisplayLayoutApply) =>
    invoke<string>("cmd_displays_confirm", { layout: layout ?? null }),
  displaysRevert: () => invoke<DisplayOverview>("cmd_displays_revert"),
  displaysSetNightLight: (enabled: boolean, kelvin: number) =>
    invoke<[boolean, number]>("cmd_displays_set_night_light", { enabled, kelvin }),
  displaysSetBrightness: (percent: number, outputName?: string) =>
    invoke<number>("cmd_displays_set_brightness", {
      outputName: outputName ?? null,
      percent,
    }),

  // 2. Bluetooth (BlueZ)
  btOverview: () => invoke<BluetoothOverview>("cmd_bt_overview"),
  btSetPower: (on: boolean) => invoke<BluetoothOverview>("cmd_bt_set_power", { on }),
  btSetDiscoverable: (on: boolean) =>
    invoke<BluetoothOverview>("cmd_bt_set_discoverable", { on }),
  btScan: (durationSecs = 5) => invoke<BluetoothOverview>("cmd_bt_scan", { durationSecs }),
  btDeviceAction: (
    mac: string,
    action: "pair" | "connect" | "disconnect" | "trust" | "remove"
  ) => invoke<string>("cmd_bt_device_action", { mac, action }),

  // 3. Printers (CUPS / IPP / Avahi mDNS)
  printersOverview: () => invoke<PrintersOverview>("cmd_printers_overview"),
  printersDiscover: () => invoke<DiscoveredPrinter[]>("cmd_printers_discover"),
  printersAdd: (name: string, uri: string, driverless = true) =>
    invoke<string>("cmd_printers_add", { name, uri, driverless }),
  printersRemove: (name: string) => invoke<string>("cmd_printers_remove", { name }),
  printersSetDefault: (name: string) => invoke<string>("cmd_printers_set_default", { name }),
  printersTestPage: (name: string) => invoke<string>("cmd_printers_test_page", { name }),
  printersCancelJob: (jobId: string) => invoke<string>("cmd_printers_cancel_job", { jobId }),

  // 4. Security, UFW Firewall (Inbound & Outbound), APT Security Patches & PAM
  secOverview: () => invoke<SecurityOverview>("cmd_sec_overview"),
  secUfwStatus: () => invoke<UfwStatus>("cmd_sec_ufw_status"),
  secUfwSyncPrivileged: () => invoke<UfwStatus>("cmd_sec_ufw_sync_privileged"),
  secUfwSetEnabled: (enabled: boolean) =>
    invoke<UfwStatus>("cmd_sec_ufw_set_enabled", { enabled }),
  secUfwSetDefaults: (incoming: string, outgoing: string) =>
    invoke<UfwStatus>("cmd_sec_ufw_set_defaults", { incoming, outgoing }),
  secUfwAddRule: (req: UfwRuleRequest) => invoke<string>("cmd_sec_ufw_add_rule", { req }),
  secUfwDeleteRule: (ruleNum: number) => invoke<string>("cmd_sec_ufw_delete_rule", { ruleNum }),
  secCheckUpdates: () => invoke<AptUpdateSummary>("cmd_sec_check_updates"),
  secRunUpgrade: (securityOnly: boolean) =>
    invoke<string>("cmd_sec_run_upgrade", { securityOnly }),
  secSetUnattended: (enable: boolean) => invoke<boolean>("cmd_sec_set_unattended", { enable }),
  secSetSshd: (enable: boolean) => invoke<boolean>("cmd_sec_set_sshd", { enable }),
  secChangePassword: (currentPwd: string, newPwd: string) =>
    invoke<string>("cmd_sec_change_password", { currentPwd, newPwd }),

  // 5. Network Advanced, Input/IME, GTK Theme, Default Apps, Autostart, Time & About
  sysNetworkAdvanced: () => invoke<NetworkAdvancedOverview>("cmd_sys_network_advanced"),
  sysSetAirplaneMode: (enabled: boolean) =>
    invoke<boolean>("cmd_sys_set_airplane_mode", { enabled }),
  sysToggleNmConnection: (name: string, up: boolean) =>
    invoke<string>("cmd_sys_toggle_nm_connection", { name, up }),
  sysSetDns: (connName: string, dnsRaw: string) =>
    invoke<string>("cmd_sys_set_dns", { connName, dnsRaw }),
  sysGetInput: () => invoke<InputSettingsOverview>("cmd_sys_get_input"),
  sysApplyInput: (
    tapToClick: boolean,
    naturalScrolling: boolean,
    disableWhileTyping: boolean,
    pointerSpeed: number,
    keyboardLayout: string,
    repeatDelayMs: number,
    repeatRate: number
  ) =>
    invoke<InputSettingsOverview>("cmd_sys_apply_input", {
      tapToClick,
      naturalScrolling,
      disableWhileTyping,
      pointerSpeed,
      keyboardLayout,
      repeatDelayMs,
      repeatRate,
    }),
  sysLaunchImeConfig: () => invoke<string>("cmd_sys_launch_ime_config"),
  sysGetGtkTheme: () => invoke<GtkThemeSettings>("cmd_sys_get_gtk_theme"),
  sysSaveGtkTheme: (
    preferDark: boolean,
    themeName: string,
    iconTheme: string,
    cursorTheme: string
  ) =>
    invoke<GtkThemeSettings>("cmd_sys_save_gtk_theme", {
      preferDark,
      themeName,
      iconTheme,
      cursorTheme,
    }),
  sysGetDefaultApps: () => invoke<DefaultAppsOverview>("cmd_sys_get_default_apps"),
  sysSetDefaultApp: (role: string, desktopId: string) =>
    invoke<DefaultAppsOverview>("cmd_sys_set_default_app", { role, desktopId }),
  sysListAutostart: () => invoke<AutostartEntry[]>("cmd_sys_list_autostart"),
  sysToggleAutostart: (fileName: string, enabled: boolean) =>
    invoke<AutostartEntry[]>("cmd_sys_toggle_autostart", { fileName, enabled }),
  sysRemoveAutostart: (fileName: string) =>
    invoke<AutostartEntry[]>("cmd_sys_remove_autostart", { fileName }),
  sysTimeAbout: () => invoke<TimeAndSystemAbout>("cmd_sys_time_about"),
  sysSetNtp: (enabled: boolean) => invoke<boolean>("cmd_sys_set_ntp", { enabled }),
  sysSetTimezone: (tz: string) => invoke<string>("cmd_sys_set_timezone", { tz }),
  sysSetHostname: (host: string) => invoke<string>("cmd_sys_set_hostname", { host }),
  sysOpenFallbackTool: (toolKey: string) =>
    invoke<string>("cmd_sys_open_fallback_tool", { toolKey }),
};

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function formatSpeedKbs(kbs: number): string {
  if (!Number.isFinite(kbs) || kbs < 0.1) return "0 KB/s";
  if (kbs >= 1024) return `${(kbs / 1024).toFixed(1)} MB/s`;
  return `${kbs.toFixed(0)} KB/s`;
}

export function formatUptime(secs: number): string {
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function formatTimestamp(ts: number): string {
  if (!ts) return "—";
  const d = new Date(ts * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}
