import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Activity,
  Download,
  FileImage,
  FileMusic,
  FileText,
  FileVideo,
  FolderOpen,
  HardDrive,
  Home,
  Monitor,
  Settings,
  Sparkles,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { CommandPalette } from "./components/CommandPalette";
import { DesktopShellModal } from "./components/DesktopShellModal";
import { TitleBar } from "./components/TitleBar";
import {
  CornerTelemetryWindow,
  CornerWorkspacesWindow,
  DesktopClockWindow,
  NotchDrawerWindow,
  SpotlightWindow,
  ZenNotchBarWindow,
} from "./hud/HudWindows";
import { CalendarFlyoutWindow } from "./hud/CalendarFlyoutWindow";
import { LockCurtainWindow } from "./hud/LockCurtainWindow";
import { PerfBentoWindow } from "./hud/PerfBentoWindow";
import { AudioFlyoutWindow, WifiFlyoutWindow } from "./hud/QuickFlyoutWindow";
import { TrayOverflowWindow } from "./hud/TrayOverflowWindow";
import { api, formatBytes } from "./lib/api";
import type {
  BackdropMode,
  DriveInfo,
  MiniTelemetry,
  ModuleId,
  QuickAccessItem,
  SettingsCategoryId,
} from "./lib/types";
import { DiskAnalyzerView } from "./modules/DiskAnalyzerView";
import { ExplorerView } from "./modules/ExplorerView";
import { PerformanceView } from "./modules/PerformanceView";
import { SystemSettingsView } from "./modules/SystemSettingsView";
import { TaskManagerView } from "./modules/TaskManagerView";

const VALID_SETTINGS_CATS: SettingsCategoryId[] = [
  "network",
  "bluetooth",
  "displays",
  "printers",
  "sound",
  "input",
  "desktop",
  "apps",
  "security",
  "system",
];

function getWindowKind(): string {
  // Support ?window=<kind> override for automated Playwright testing across all 8 HUD windows
  const params = new URLSearchParams(window.location.search);
  const queryWin = params.get("window");
  if (queryWin) return queryWin;
  try {
    const label = getCurrentWindow().label;
    if (label) return label;
  } catch {
    // browser preview fallback
  }
  return "main";
}

function quickIcon(name: string) {
  const cls = "w-3.5 h-3.5 shrink-0";
  switch (name) {
    case "home":
      return <Home className={`${cls} text-[#FB923C]`} />;
    case "monitor":
      return <Monitor className={`${cls} text-[#E4E4E7]`} />;
    case "download":
      return <Download className={`${cls} text-[#FB923C]`} />;
    case "image":
      return <FileImage className={`${cls} text-[#FBBF24]`} />;
    case "film":
      return <FileVideo className={`${cls} text-[#A1A1AA]`} />;
    case "music":
      return <FileMusic className={`${cls} text-[#FB923C]`} />;
    default:
      return <FileText className={`${cls} text-[#A1A1AA]`} />;
  }
}

function MainSuite() {
  const [activeModule, setActiveModule] = useState<ModuleId>(() => {
    const m = new URLSearchParams(window.location.search).get("module");
    if (
      m === "explorer" ||
      m === "taskmgr" ||
      m === "disk" ||
      m === "perf" ||
      m === "settings"
    ) {
      return m;
    }
    return "explorer";
  });
  const [settingsCat, setSettingsCat] = useState<SettingsCategoryId>(() => {
    const t = new URLSearchParams(window.location.search).get("tab") as SettingsCategoryId | null;
    return t && VALID_SETTINGS_CATS.includes(t) ? t : "displays";
  });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shellModalOpen, setShellModalOpen] = useState(false);
  const [drives, setDrives] = useState<DriveInfo[]>([]);
  const [quickAccess, setQuickAccess] = useState<QuickAccessItem[]>([]);
  const [telemetry, setTelemetry] = useState<MiniTelemetry | null>(null);
  const [backdrop, setBackdrop] = useState<BackdropMode>("matte");
  const [glassOpacity, setGlassOpacity] = useState(0.92);
  const [pendingExplorerPath, setPendingExplorerPath] = useState<string | null>(null);

  useEffect(() => {
    api.getDrives().then(setDrives).catch(() => {});
    api.getQuickAccess().then(setQuickAccess).catch(() => {});
    const pullTel = () => {
      api.getMiniTelemetry().then(setTelemetry).catch(() => {});
    };
    pullTel();
    const id = setInterval(pullTel, 2200);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.ctrlKey && e.key === "1") {
        e.preventDefault();
        setActiveModule("explorer");
      } else if (e.ctrlKey && e.key === "2") {
        e.preventDefault();
        setActiveModule("taskmgr");
      } else if (e.ctrlKey && e.key === "3") {
        e.preventDefault();
        setActiveModule("disk");
      } else if (e.ctrlKey && e.key === "4") {
        e.preventDefault();
        setActiveModule("perf");
      } else if (e.ctrlKey && e.key === "5") {
        e.preventDefault();
        setActiveModule("settings");
      } else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "i") {
        e.preventDefault();
        setActiveModule("settings");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    try {
      listen<string>("switch-module", (e) => {
        const m = e.payload;
        if (
          m === "explorer" ||
          m === "taskmgr" ||
          m === "disk" ||
          m === "perf" ||
          m === "settings"
        ) {
          setActiveModule(m);
        } else if (m.startsWith("settings:")) {
          const cat = m.slice("settings:".length) as SettingsCategoryId;
          if (VALID_SETTINGS_CATS.includes(cat)) {
            setSettingsCat(cat);
          }
          setActiveModule("settings");
        } else if (m === "shell") {
          setShellModalOpen(true);
        }
      })
        .then((fn) => {
          unlisten = fn;
        })
        .catch(() => {});
    } catch {
      // ignore in browser preview
    }
    return () => unlisten?.();
  }, []);

  const handleChangeBackdrop = async (mode: BackdropMode) => {
    setBackdrop(mode);
    await api.setBackdrop(mode).catch(() => {});
  };

  const openPathInExplorer = (path: string) => {
    setPendingExplorerPath(path);
    setActiveModule("explorer");
  };

  const primaryDrivePct = drives[0] ? `${Math.round(drives[0].usedPercent)}%` : "—";

  const navItems: {
    id: ModuleId;
    label: string;
    meta: string;
    icon: typeof FolderOpen;
  }[] = [
    { id: "explorer", label: "File Explorer", meta: "Ctrl+1", icon: FolderOpen },
    {
      id: "taskmgr",
      label: "Task Manager",
      meta: telemetry ? `${Math.round(telemetry.cpuPercent)}%` : "Ctrl+2",
      icon: Activity,
    },
    { id: "disk", label: "Disk Analyzer", meta: primaryDrivePct, icon: HardDrive },
    { id: "perf", label: "Hiệu năng", meta: "Ctrl+4", icon: Zap },
    { id: "settings", label: "Cài đặt", meta: "Ctrl+5", icon: Settings },
  ];

  return (
    <div
      style={{
        backgroundColor:
          backdrop === "solid"
            ? undefined
            : `rgba(8, 8, 11, ${glassOpacity.toFixed(2)})`,
      }}
      className={`silk-shell ${
        backdrop === "solid" ? "solid-mode" : ""
      } w-full h-full flex overflow-hidden rounded-[14px]`}
    >
      {/* Zen Notch Matte Ink Sidebar */}
      <aside className="w-[238px] shrink-0 bg-[#050507]/85 border-r border-white/[0.07] flex flex-col p-3.5 gap-4 overflow-y-auto">
        <div
          data-tauri-drag-region
          className="drag-region flex items-center justify-between px-1.5 pt-0.5"
        >
          <div className="flex items-center gap-2.5 pointer-events-none">
            <div className="w-6 h-6 rounded-lg bg-[#FB923C]/18 border border-[#FB923C]/45 flex items-center justify-center">
              <span className="w-2.5 h-2.5 rotate-45 rounded-[2px] bg-[#FB923C]" />
            </div>
            <span className="text-[14.5px] font-semibold tracking-tight text-[#FAFAFA]">
              Chủ nhân
            </span>
          </div>
          <span className="text-[10.5px] font-mono font-medium text-[#FB923C] px-2 py-0.5 rounded-full bg-[#FB923C]/12 border border-[#FB923C]/30">
            Debian
          </span>
        </div>

        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`nav-${item.id}`}
                onClick={() => setActiveModule(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] transition-all ${
                  active
                    ? "bg-[#FB923C]/[0.15] text-white font-semibold shadow-[inset_0_0_0_1px_rgba(251,146,60,0.4)]"
                    : "text-[#A1A1AA] hover:bg-white/[0.045] hover:text-[#FAFAFA]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`w-4 h-4 ${
                      active ? "text-[#FB923C]" : "text-[#71717A]"
                    }`}
                  />
                  <span>{item.label}</span>
                </span>
                <span
                  className={`font-mono text-[10.5px] tabular ${
                    active ? "text-[#FB923C]" : "text-[#52525B]"
                  }`}
                >
                  {active ? "●" : item.meta}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Quick Access */}
        <div className="space-y-1 pt-1 border-t border-white/[0.07]">
          <div className="px-2.5 pb-1 text-[11px] font-medium text-[#71717A]">
            Truy cập nhanh
          </div>
          {quickAccess.slice(0, 6).map((qa) => (
            <button
              key={qa.path}
              type="button"
              onClick={() => openPathInExplorer(qa.path)}
              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[12.5px] text-[#D4D4D8] hover:bg-white/[0.05] hover:text-white transition-colors"
            >
              {quickIcon(qa.icon)}
              <span className="truncate">{qa.label}</span>
            </button>
          ))}
        </div>

        {/* Mounted Drives */}
        <div className="space-y-2 pt-1 border-t border-white/[0.07]">
          <div className="px-2.5 text-[11px] font-medium text-[#71717A]">Ổ đĩa</div>
          {drives.map((d, idx) => (
            <button
              key={d.mountPoint}
              type="button"
              onClick={() => openPathInExplorer(d.mountPoint)}
              className="w-full text-left p-2.5 rounded-xl bg-white/[0.025] hover:bg-white/[0.06] border border-white/[0.07] transition-colors"
            >
              <div className="flex items-center justify-between text-[12px]">
                <span className="truncate font-medium text-[#E4E4E7]">{d.name}</span>
                <span className="font-mono text-[10.5px] tabular text-[#FB923C]">
                  {d.usedPercent}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-white/[0.08] mt-2 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.min(100, d.usedPercent)}%`,
                    background:
                      d.usedPercent > 88
                        ? "#F87171"
                        : idx === 0
                        ? "linear-gradient(90deg, #FB923C, #FDBA74)"
                        : "#A1A1AA",
                  }}
                />
              </div>
              <div className="mt-1.5 font-mono text-[10px] text-[#71717A] tabular">
                Trống {formatBytes(d.availableBytes)} / {formatBytes(d.totalBytes)}
              </div>
            </button>
          ))}
        </div>

        {/* Bottom Desktop Settings Trigger */}
        <div className="mt-auto pt-2 border-t border-white/[0.07]">
          <button
            type="button"
            data-testid="open-desktop-settings"
            onClick={() => setShellModalOpen(true)}
            className="w-full px-3 py-2.5 rounded-xl bg-[#FB923C]/[0.11] hover:bg-[#FB923C]/[0.2] border border-[#FB923C]/30 flex items-center justify-between text-[12px] text-[#FAFAFA] transition-all"
          >
            <span className="flex items-center gap-2 font-medium">
              <Sparkles className="w-3.5 h-3.5 text-[#FB923C]" />
              Cài đặt Desktop
            </span>
            <span className="text-[10.5px] text-[#FB923C]">Desktop</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <TitleBar
          activeModule={activeModule}
          onOpenPalette={() => setPaletteOpen(true)}
        />

        <main className="flex-1 flex min-h-0 min-w-0 overflow-hidden">
          {activeModule === "explorer" && (
            <ExplorerView
              drives={drives}
              initialPath={pendingExplorerPath}
              onConsumeInitialPath={() => setPendingExplorerPath(null)}
            />
          )}
          {activeModule === "taskmgr" && <TaskManagerView />}
          {activeModule === "disk" && <DiskAnalyzerView drives={drives} />}
          {activeModule === "perf" && <PerformanceView />}
          {activeModule === "settings" && (
            <SystemSettingsView
              initialCategory={settingsCat}
              backdrop={backdrop}
              onChangeBackdrop={handleChangeBackdrop}
              glassOpacity={glassOpacity}
              onChangeGlassOpacity={setGlassOpacity}
              onOpenPerfAudio={() => setActiveModule("perf")}
            />
          )}
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onSelectModule={setActiveModule}
        onOpenExplorerPath={openPathInExplorer}
        onOpenDesktopShell={() => setShellModalOpen(true)}
        drives={drives}
      />

      <DesktopShellModal
        open={shellModalOpen}
        onClose={() => setShellModalOpen(false)}
        backdrop={backdrop}
        onChangeBackdrop={handleChangeBackdrop}
        glassOpacity={glassOpacity}
        onChangeGlassOpacity={setGlassOpacity}
      />
    </div>
  );
}

export default function App() {
  const kind = getWindowKind();

  useEffect(() => {
    if (kind !== "main") {
      requestAnimationFrame(() => {
        api.revealHud().catch(() => {});
      });
    }
  }, [kind]);

  if (kind === "island") return <ZenNotchBarWindow />;
  if (kind === "corner_ws") return <CornerWorkspacesWindow />;
  if (kind === "corner_tel") return <CornerTelemetryWindow />;
  if (kind === "notch_drawer") return <NotchDrawerWindow />;
  if (kind === "desktop_clock") return <DesktopClockWindow />;
  if (kind === "spotlight") return <SpotlightWindow />;
  if (kind === "tray_overflow") return <TrayOverflowWindow />;
  if (kind === "lock_curtain") return <LockCurtainWindow />;
  if (kind === "wifi_flyout") return <WifiFlyoutWindow />;
  if (kind === "audio_flyout") return <AudioFlyoutWindow />;
  if (kind === "calendar_flyout") return <CalendarFlyoutWindow />;
  if (kind === "perf_bento") return <PerfBentoWindow />;
  return <MainSuite />;
}
