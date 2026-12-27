import { listen } from "@tauri-apps/api/event";
import {
  Activity,
  AppWindow,
  Calculator,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  Globe,
  HardDrive,
  LayoutGrid,
  Lock,
  Moon,
  Power,
  RotateCcw,
  Search,
  Settings,
  SlidersHorizontal,
  Volume1,
  Volume2,
  VolumeX,
  Wifi,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import type {
  AudioOverview,
  InstalledApp,
  IslandConfig,
  MiniTelemetry,
  OpenWindowItem,
  PinnedAppItem,
  SearchHit,
  WorkspaceInfo,
} from "../lib/types";

const DEFAULT_ISLAND_CONFIG: IslandConfig = {
  showPinnedApps: true,
  hiddenPinnedNames: [],
  showPerfButton: true,
  showTrayButton: true,
  showHideButton: true,
  showTelemetryPill: true,
  showClockSeconds: true,
  showWorkspaces: true,
};

function shortAppLabel(win: OpenWindowItem): string {
  const clean = win.processName.trim();
  const low = clean.toLowerCase();
  if (low.includes("firefox")) return "Firefox";
  if (low === "code") return "VS Code";
  if (low.includes("chromium")) return "Chromium";
  if (low.includes("terminal") || low === "konsole" || low === "alacritty") return "Terminal";
  return clean.length > 11 ? clean.slice(0, 10) + "…" : clean || "App";
}

function findMatchingWindow(
  pin: PinnedAppItem,
  openWins: OpenWindowItem[]
): OpenWindowItem | undefined {
  const pk = pin.processKey.toLowerCase();
  const pinName = pin.name.toLowerCase();
  const matches = openWins.filter((w) => {
    const wp = w.processName.toLowerCase();
    if (pk && (wp === pk || wp.includes(pk) || pk.includes(wp))) return true;
    if (pinName.length >= 4 && w.title.toLowerCase().includes(pinName)) return true;
    return false;
  });
  return matches.find((m) => m.isFocused) || matches[0];
}

/**
 * 1. Style 5 — Zen Notch (Single Ultra-Compact Top-Center Dynamic Notch — 99% Open Screen!)
 */
export function ZenNotchBarWindow() {
  const [now, setNow] = useState(() => new Date());
  const [ws, setWs] = useState<WorkspaceInfo>({ current: 0, total: 3, names: ["1", "2", "3"] });
  const [bgCount, setBgCount] = useState(0);
  const [tel, setTel] = useState<MiniTelemetry | null>(null);
  const [audioQuick, setAudioQuick] = useState<AudioOverview | null>(null);
  const [cfg, setCfg] = useState<IslandConfig>(DEFAULT_ISLAND_CONFIG);

  useEffect(() => {
    const clk = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(clk);
  }, []);

  useEffect(() => {
    api.getIslandConfig().then(setCfg).catch(() => {});
    let unlisten: (() => void) | undefined;
    try {
      listen<IslandConfig>("island-config-changed", (e) => {
        if (e.payload) setCfg(e.payload);
      })
        .then((fn) => {
          unlisten = fn;
        })
        .catch(() => {});
    } catch {
      // browser preview
    }
    return () => unlisten?.();
  }, []);

  useEffect(() => {
    let ticks = 0;
    const pull = () => {
      ticks += 1;
      api.getWorkspaces().then(setWs).catch(() => {});
      api.getMiniTelemetry().then(setTel).catch(() => {});
      api.getAudioOverview(false).then(setAudioQuick).catch(() => {});
      if (ticks === 1 || ticks % 4 === 0) {
        api
          .listBackgroundApps()
          .then((list) => setBgCount(list.length))
          .catch(() => {});
      }
    };
    pull();
    const id = setInterval(pull, 1800);
    return () => clearInterval(id);
  }, []);

  const handleVolumeWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const cur = audioQuick?.volumePercent ?? 50;
    const next = Math.max(0, Math.min(100, cur + (e.deltaY < 0 ? 4 : -4)));
    setAudioQuick((prev) => (prev ? { ...prev, volumePercent: next, muted: next === 0 } : prev));
    api.setMasterVolume(next).catch(() => {});
  };

  const TrayVolIcon =
    audioQuick?.muted || audioQuick?.volumePercent === 0
      ? VolumeX
      : (audioQuick?.volumePercent ?? 50) < 45
      ? Volume1
      : Volume2;

  const pad = (n: number) => String(n).padStart(2, "0");
  const timeStr = cfg.showClockSeconds
    ? `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
    : `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const dateStr = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}`;

  return (
    <div className="w-full h-full flex items-start justify-center select-none bg-transparent">
      <div className="h-[40px] w-full px-3.5 rounded-b-[20px] bg-[#050507]/[0.96] border border-t-0 border-white/[0.14] shadow-[0_14px_38px_rgba(0,0,0,0.82)] flex items-center justify-between gap-2">
        {/* Left: Start Diamond + Notch App Drawer + Workspaces */}
        <div className="flex items-center gap-1.5 no-drag shrink-0">
          <button
            type="button"
            data-testid="notch-start-btn"
            title="Start (Super / Alt+Space)"
            onClick={() => api.toggleHud("spotlight").catch(() => {})}
            className="w-7 h-7 rounded-lg bg-[#FB923C]/18 hover:bg-[#FB923C]/30 border border-[#FB923C]/45 flex items-center justify-center transition-colors"
          >
            <span className="w-2.5 h-2.5 rotate-45 rounded-[2px] bg-[#FB923C]" />
          </button>

          {cfg.showPinnedApps && (
            <button
              type="button"
              data-testid="notch-drawer-btn"
              title="Ứng dụng ghim & Cửa sổ"
              onClick={() => api.toggleNotchDrawer().catch(() => {})}
              className="w-7 h-7 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
          )}

          {cfg.showWorkspaces && (
            <div className="flex items-center gap-0.5 ml-0.5">
              {Array.from({ length: Math.min(4, Math.max(1, ws.total)) }).map((_, i) => (
                <button
                  key={i}
                  type="button"
                  data-testid={`notch-ws-${i}`}
                  title={`Không gian ${i + 1}`}
                  onClick={() => {
                    setWs((prev) => ({ ...prev, current: i }));
                    api.switchWorkspace(i).catch(() => {});
                  }}
                  className={`w-5 h-5 rounded-md font-mono text-[10.5px] transition-colors ${
                    ws.current === i
                      ? "bg-white/[0.14] text-white font-bold"
                      : "text-[#71717A] hover:text-[#E4E4E7] hover:bg-white/[0.06]"
                  }`}
                >
                  {i + 1}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Center: Crisp Clock + Date */}
        <button
          type="button"
          data-testid="notch-clock-btn"
          title="Cài đặt Desktop"
          onClick={() => api.focusMainModule("shell").catch(() => {})}
          className="no-drag px-2 py-1 rounded-lg hover:bg-white/[0.07] flex items-center gap-2 font-mono tabular transition-colors"
        >
          <span className="text-[12px] font-semibold text-[#FAFAFA]">{timeStr}</span>
          <span className="text-[10.5px] text-[#71717A]">{dateStr}</span>
        </button>

        {/* Right: Telemetry, Tray ⌃, Wi-Fi, Audio, Perf ⚡, Quick Hide ⌄ */}
        <div className="flex items-center gap-1 no-drag shrink-0">
          {cfg.showTelemetryPill && tel && (
            <button
              type="button"
              data-testid="notch-tel-btn"
              title="Task Manager"
              onClick={() => api.focusMainModule("taskmgr").catch(() => {})}
              className="px-2 py-0.5 rounded-md bg-white/[0.05] hover:bg-white/[0.1] font-mono text-[10.5px] tabular flex items-center gap-1"
            >
              <span className="text-[#FB923C]">{Math.round(tel.cpuPercent)}%</span>
              <span className="text-white/20">·</span>
              <span className="text-[#D4D4D8]">{tel.memUsedGb.toFixed(1)}G</span>
            </button>
          )}

          {cfg.showTrayButton && (
            <button
              type="button"
              data-testid="notch-tray-btn"
              title={`Chạy ngầm (${bgCount})`}
              onClick={() => api.toggleTrayOverflow().catch(() => {})}
              className="relative w-7 h-7 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors"
            >
              <ChevronUp className="w-3.5 h-3.5" />
              {bgCount > 0 && (
                <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[#34D399]" />
              )}
            </button>
          )}

          <button
            type="button"
            data-testid="notch-wifi-btn"
            title="Wi-Fi"
            onClick={() => api.openQuickFlyout("wifi").catch(() => {})}
            className="w-7 h-7 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.08] flex items-center justify-center transition-colors"
          >
            <Wifi className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            data-testid="notch-audio-btn"
            title={
              audioQuick
                ? audioQuick.muted
                  ? "Âm thanh · Tắt tiếng"
                  : `Âm thanh · ${audioQuick.volumePercent}%`
                : "Âm thanh"
            }
            onClick={() => api.openQuickFlyout("audio").catch(() => {})}
            onWheel={handleVolumeWheel}
            className={`w-7 h-7 rounded-lg hover:bg-white/[0.08] flex items-center justify-center transition-colors ${
              audioQuick?.muted ? "text-[#F87171]" : "text-[#A1A1AA] hover:text-[#FB923C]"
            }`}
          >
            <TrayVolIcon className="w-3.5 h-3.5" />
          </button>

          {cfg.showPerfButton && (
            <button
              type="button"
              data-testid="notch-perf-btn"
              title="Hiệu năng (Ctrl+Shift+P)"
              onClick={() => api.togglePerfBento().catch(() => {})}
              className="w-7 h-7 rounded-lg bg-[#FB923C]/14 hover:bg-[#FB923C]/26 text-[#FB923C] flex items-center justify-center transition-colors"
            >
              <Zap className="w-3.5 h-3.5" />
            </button>
          )}

          {cfg.showHideButton && (
            <button
              type="button"
              data-testid="notch-hide-btn"
              title="Ẩn thanh"
              onClick={() => api.collapseIsland().catch(() => {})}
              className="w-6 h-7 rounded-lg text-[#71717A] hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * 2. Style 5 — Expandable Notch Drawer (Pinned .desktop Apps + Running Windows + 4 Quick Tools + Search)
 */
export function NotchDrawerWindow() {
  const [pinnedApps, setPinnedApps] = useState<PinnedAppItem[]>([]);
  const [openWins, setOpenWins] = useState<OpenWindowItem[]>([]);
  const [cfg, setCfg] = useState<IslandConfig>(DEFAULT_ISLAND_CONFIG);

  const refresh = () => {
    api.getIslandConfig().then(setCfg).catch(() => {});
    api.listPinnedApps(false).then(setPinnedApps).catch(() => {});
    api.listOpenWindows().then(setOpenWins).catch(() => {});
  };

  useEffect(() => {
    refresh();
    let unlistenOpen: (() => void) | undefined;
    let unlistenCfg: (() => void) | undefined;
    try {
      listen("notch_drawer-opened", refresh)
        .then((fn) => {
          unlistenOpen = fn;
        })
        .catch(() => {});
      listen<IslandConfig>("island-config-changed", (e) => {
        if (e.payload) setCfg(e.payload);
        api.listPinnedApps(false).then(setPinnedApps).catch(() => {});
      })
        .then((fn) => {
          unlistenCfg = fn;
        })
        .catch(() => {});
    } catch {
      // browser preview
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") api.hideNotchDrawer().catch(() => {});
    };
    window.addEventListener("keydown", onKey);
    return () => {
      unlistenOpen?.();
      unlistenCfg?.();
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const hiddenSet = useMemo(
    () => new Set(cfg.hiddenPinnedNames.map((n) => n.toLowerCase())),
    [cfg.hiddenPinnedNames]
  );

  const visiblePinned = useMemo(
    () => pinnedApps.filter((p) => !hiddenSet.has(p.name.toLowerCase())),
    [pinnedApps, hiddenSet]
  );

  const { pinnedWithState, extraOpenWins } = useMemo(() => {
    const matched = new Set<number>();
    const mapped = visiblePinned.map((pin) => {
      const win = findMatchingWindow(pin, openWins);
      if (win) matched.add(win.hwnd);
      return { pin, win };
    });
    return {
      pinnedWithState: mapped,
      extraOpenWins: openWins.filter((w) => !matched.has(w.hwnd)),
    };
  }, [visiblePinned, openWins]);

  const closeAndRun = (fn: () => void) => {
    fn();
    api.hideNotchDrawer().catch(() => {});
  };

  return (
    <div className="w-full h-full rounded-[20px] bg-[#0A0A0D]/[0.96] border border-white/[0.13] border-t-[#FB923C]/45 p-3.5 flex flex-col justify-between gap-2.5 select-none">
      {/* Row 1: Pinned Apps + Running Windows + Core Tools */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto py-0.5">
          {pinnedWithState.map(({ pin, win }) => {
            const focused = Boolean(win?.isFocused);
            const running = Boolean(win);
            return (
              <button
                key={pin.lnkPath}
                type="button"
                title={win ? `${pin.name} · ${win.title}` : pin.name}
                onClick={() =>
                  closeAndRun(() => {
                    if (win) api.activateWindow(win.hwnd).catch(() => {});
                    else api.launchTarget(pin.lnkPath).catch(() => {});
                  })
                }
                className={`relative w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 transition-all hover:-translate-y-0.5 ${
                  focused
                    ? "bg-[#FB923C]/18 border-[#FB923C]/50"
                    : running
                    ? "bg-white/[0.08] border-white/[0.15]"
                    : "bg-white/[0.04] border-white/[0.08] hover:bg-white/[0.1]"
                }`}
              >
                {pin.iconDataUri ? (
                  <img
                    src={pin.iconDataUri}
                    alt={pin.name}
                    className="w-5 h-5 object-contain"
                    draggable={false}
                  />
                ) : (
                  <AppWindow className="w-4 h-4 text-[#FB923C]" />
                )}
                {focused ? (
                  <span className="absolute -bottom-[2px] left-1/2 -translate-x-1/2 w-4 h-[2.5px] rounded-full bg-[#FB923C]" />
                ) : running ? (
                  <span className="absolute -bottom-[2px] left-1/2 -translate-x-1/2 w-1.5 h-[2.5px] rounded-full bg-[#A1A1AA]" />
                ) : null}
              </button>
            );
          })}

          {extraOpenWins.slice(0, 3).map((w) => (
            <button
              key={w.hwnd}
              type="button"
              onClick={() => closeAndRun(() => api.activateWindow(w.hwnd).catch(() => {}))}
              className="h-10 px-2.5 rounded-xl bg-white/[0.045] hover:bg-white/[0.1] border border-white/[0.08] text-[11.5px] text-[#E4E4E7] flex items-center gap-1.5 shrink-0 max-w-[116px]"
            >
              <AppWindow className="w-3.5 h-3.5 text-[#FB923C] shrink-0" />
              <span className="truncate">{shortAppLabel(w)}</span>
            </button>
          ))}
        </div>

        <div className="w-[1px] h-7 bg-white/10 shrink-0" />

        {/* 4 Core Tools */}
        <div className="flex items-center gap-1.5 shrink-0">
          {[
            { id: "explorer", title: "Explorer", icon: FolderOpen, cls: "text-[#FAFAFA]" },
            { id: "taskmgr", title: "Task Manager", icon: Activity, cls: "text-[#FB923C]" },
            { id: "disk", title: "Disk Analyzer", icon: HardDrive, cls: "text-[#FAFAFA]" },
            { id: "perf", title: "Hiệu năng", icon: Zap, cls: "text-[#FB923C]" },
          ].map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                data-testid={`drawer-tool-${tool.id}`}
                title={tool.title}
                onClick={() => closeAndRun(() => api.focusMainModule(tool.id).catch(() => {}))}
                className="w-9 h-9 rounded-xl bg-white/[0.045] hover:bg-[#FB923C]/18 border border-white/[0.08] flex items-center justify-center transition-colors"
              >
                <Icon className={`w-4 h-4 ${tool.cls}`} />
              </button>
            );
          })}
        </div>
      </div>

      {/* Row 2: Quick Search Trigger */}
      <button
        type="button"
        data-testid="drawer-search-btn"
        onClick={() => {
          api.hideNotchDrawer().catch(() => {});
          api.toggleHud("spotlight").catch(() => {});
        }}
        className="w-full h-10 px-3.5 rounded-xl bg-white/[0.045] hover:bg-white/[0.08] border border-white/[0.08] flex items-center justify-between text-[12.5px] text-[#A1A1AA] transition-colors"
      >
        <span className="flex items-center gap-2">
          <Search className="w-3.5 h-3.5 text-[#FB923C]" />
          <span>Tìm ứng dụng, tệp, cài đặt hoặc phép tính...</span>
        </span>
        <span className="font-mono text-[10.5px] px-2 py-0.5 rounded-md bg-[#FB923C]/16 text-[#FB923C]">
          Super
        </span>
      </button>
    </div>
  );
}

/**
 * 3. Style 5 — Desktop Editorial Clock (sits cleanly behind apps)
 */
export function DesktopClockWindow() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 5000);
    return () => clearInterval(id);
  }, []);

  const hours = String(now.getHours()).padStart(2, "0");
  const mins = String(now.getMinutes()).padStart(2, "0");
  const dateText = now.toLocaleDateString("vi-VN", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const greeting =
    now.getHours() < 12
      ? "Chào buổi sáng"
      : now.getHours() < 18
      ? "Chào buổi chiều"
      : "Chào buổi tối";

  return (
    <div className="w-full h-full flex flex-col items-start justify-center select-none px-4">
      <div
        className="font-extralight tracking-[-4px] leading-none text-[108px] text-[#FAFAFA] tabular pointer-events-none"
        style={{ filter: "drop-shadow(0 18px 40px rgba(0,0,0,0.65))" }}
      >
        {hours}:{mins}
      </div>
      <div className="mt-3 flex items-center gap-3 text-[14px] text-[#D4D4D8] pointer-events-none">
        <span className="capitalize">{dateText}</span>
        <span className="opacity-35">•</span>
        <span className="text-[#FB923C] font-medium">{greeting}, Chủ nhân</span>
      </div>
      <button
        type="button"
        data-testid="desktop-clock-search"
        onClick={() => api.toggleHud("spotlight").catch(() => {})}
        className="no-drag mt-5 w-[380px] max-w-full h-10 px-4 rounded-full bg-[#0A0A0D]/80 hover:bg-[#141418]/90 border border-white/[0.12] flex items-center justify-between text-[12.5px] text-[#A1A1AA] transition-all"
      >
        <span className="flex items-center gap-2.5">
          <Search className="w-3.5 h-3.5 text-[#FB923C]" />
          <span>Tìm kiếm...</span>
        </span>
        <span className="font-mono text-[10.5px] px-2 py-0.5 rounded-full bg-white/[0.08] text-[#FAFAFA]">
          Super
        </span>
      </button>
    </div>
  );
}

const DEBIAN_SETTINGS_ENTRIES: { title: string; keywords: string; target: string }[] = [
  { title: "Cài đặt Mạng (NetworkManager)", keywords: "wifi network mang nm", target: "nm-connection-editor" },
  { title: "Cài đặt Âm thanh (PipeWire / PulseAudio)", keywords: "sound audio volume mic loa", target: "pavucontrol" },
  { title: "Bộ lọc EQ (EasyEffects)", keywords: "eq equalizer audio easyeffects", target: "easyeffects" },
  { title: "Cài đặt Hệ thống Debian", keywords: "settings cai dat display bluetooth", target: "gnome-control-center" },
  { title: "Terminal", keywords: "terminal bash shell console", target: "x-terminal-emulator" },
];

/**
 * 4. Style 5 — Global Start Menu / Spotlight (Super / Alt+Space)
 */
export function SpotlightWindow() {
  const [query, setQuery] = useState("");
  const [apps, setApps] = useState<InstalledApp[]>([]);
  const [fileHits, setFileHits] = useState<SearchHit[]>([]);
  const [idx, setIdx] = useState(0);
  const [confirmPower, setConfirmPower] = useState<"restart" | "shutdown" | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    api.listInstalledApps().then(setApps).catch(() => {});
    let unlisten: (() => void) | undefined;
    try {
      listen("spotlight-opened", () => {
        setQuery("");
        setFileHits([]);
        setConfirmPower(null);
        setIdx(0);
        setTimeout(() => inputRef.current?.focus(), 20);
      })
        .then((fn) => {
          unlisten = fn;
        })
        .catch(() => {});
    } catch {
      // browser preview
    }
    return () => unlisten?.();
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || q.startsWith("=")) {
      setFileHits([]);
      return;
    }
    const timer = setTimeout(() => {
      api.quickFileSearch(q).then(setFileHits).catch(() => {});
    }, 160);
    return () => clearTimeout(timer);
  }, [query]);

  const closeSelf = () => api.hideSpotlight().catch(() => {});

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out: {
      id: string;
      title: string;
      sub: string;
      badge: string;
      kind: "calc" | "app" | "setting" | "file" | "web";
      run: () => void;
    }[] = [];

    const expr = query.startsWith("=") ? query.slice(1).trim() : query.trim();
    if (expr && /^[0-9+\-*/().%\s^]+$/.test(expr) && /[+\-*/%]/.test(expr)) {
      try {
        const val = Function(`"use strict"; return (${expr.replace(/\^/g, "**")});`)();
        if (typeof val === "number" && Number.isFinite(val)) {
          out.push({
            id: "calc",
            title: `= ${val}`,
            sub: `Enter để sao chép (${expr})`,
            badge: "Tính nhanh",
            kind: "calc",
            run: () => {
              navigator.clipboard?.writeText(String(val)).catch(() => {});
              closeSelf();
            },
          });
        }
      } catch {
        // ignore invalid math
      }
    }

    let appCount = 0;
    for (const a of apps) {
      if (!q || a.name.toLowerCase().includes(q) || a.category.toLowerCase().includes(q)) {
        out.push({
          id: `app-${a.name}-${a.path}`,
          title: a.name,
          sub: a.category,
          badge: "Ứng dụng",
          kind: "app",
          run: () => {
            api.launchTarget(a.path).catch(() => {});
            closeSelf();
          },
        });
        appCount += 1;
      }
      if (appCount >= (q ? 10 : 18)) break;
    }

    if (q) {
      for (const s of DEBIAN_SETTINGS_ENTRIES) {
        if (s.title.toLowerCase().includes(q) || s.keywords.includes(q)) {
          out.push({
            id: `set-${s.target}`,
            title: s.title,
            sub: s.target,
            badge: "Cài đặt",
            kind: "setting",
            run: () => {
              api.launchTarget(s.target).catch(() => {});
              closeSelf();
            },
          });
        }
      }
    }

    for (const f of fileHits) {
      out.push({
        id: `file-${f.path}`,
        title: f.name,
        sub: f.path,
        badge: f.isDir ? "Thư mục" : "Tệp",
        kind: "file",
        run: () => {
          api.openItem(f.path).catch(() => {});
          closeSelf();
        },
      });
    }

    if (q.length >= 2) {
      const raw = query.trim();
      const isUrl = /^https?:\/\//i.test(raw) || /^[a-z0-9-]+\.[a-z]{2,}/i.test(raw);
      const url = isUrl
        ? /^https?:\/\//i.test(raw)
          ? raw
          : `https://${raw}`
        : `https://www.google.com/search?q=${encodeURIComponent(raw)}`;
      out.push({
        id: "web-search",
        title: isUrl ? `Mở web: ${raw}` : `Tìm trên Google: "${raw}"`,
        sub: url,
        badge: "Web",
        kind: "web",
        run: () => {
          api.launchTarget(url).catch(() => {});
          closeSelf();
        },
      });
    }

    return out;
  }, [query, apps, fileHits]);

  useEffect(() => setIdx(0), [query]);

  const pinnedShortcuts = [
    {
      id: "explorer",
      label: "Explorer",
      icon: FolderOpen,
      color: "text-[#FAFAFA]",
      run: () => {
        api.focusMainModule("explorer").catch(() => {});
        closeSelf();
      },
    },
    {
      id: "taskmgr",
      label: "TaskMgr",
      icon: Activity,
      color: "text-[#FB923C]",
      run: () => {
        api.focusMainModule("taskmgr").catch(() => {});
        closeSelf();
      },
    },
    {
      id: "disk",
      label: "Disk",
      icon: HardDrive,
      color: "text-[#FAFAFA]",
      run: () => {
        api.focusMainModule("disk").catch(() => {});
        closeSelf();
      },
    },
    {
      id: "perf",
      label: "Hiệu năng",
      icon: Zap,
      color: "text-[#FB923C]",
      run: () => {
        api.focusMainModule("perf").catch(() => {});
        closeSelf();
      },
    },
  ];

  const handlePowerClick = (action: "sleep" | "restart" | "shutdown") => {
    if (action === "restart" || action === "shutdown") {
      if (confirmPower !== action) {
        setConfirmPower(action);
        return;
      }
    }
    api.systemPower(action).catch(() => {});
    closeSelf();
  };

  return (
    <div className="w-full h-full rounded-2xl bg-[#0A0A0D]/[0.97] border border-white/[0.14] border-t-[#FB923C]/45 flex flex-col overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/[0.08]">
        <Search className="w-4 h-4 text-[#FB923C]" />
        <input
          ref={inputRef}
          data-testid="spotlight-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") closeSelf();
            else if (e.key === "ArrowDown") {
              e.preventDefault();
              setIdx((v) => Math.min(v + 1, Math.max(0, results.length - 1)));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setIdx((v) => Math.max(v - 1, 0));
            } else if (e.key === "Enter" && results[idx]) {
              e.preventDefault();
              results[idx].run();
            }
          }}
          placeholder="Tìm kiếm..."
          className="flex-1 bg-transparent text-[14px] text-[#FAFAFA] placeholder-[#71717A] outline-none"
        />
        <button
          type="button"
          data-testid="spotlight-esc-btn"
          onClick={closeSelf}
          className="font-mono text-[10.5px] px-2.5 py-0.5 rounded-full bg-white/[0.07] text-[#A1A1AA] hover:text-white"
        >
          ESC
        </button>
      </div>

      {!query.trim() && (
        <div className="px-4 py-2.5 border-b border-white/[0.07]">
          <div className="grid grid-cols-4 gap-2">
            {pinnedShortcuts.map((p) => {
              const Icon = p.icon;
              return (
                <button
                  key={p.id}
                  type="button"
                  data-testid={`spotlight-tile-${p.id}`}
                  onClick={p.run}
                  className="py-2.5 px-2 rounded-xl bg-white/[0.035] hover:bg-[#FB923C]/14 border border-white/[0.07] flex flex-col items-center gap-1.5 transition-colors"
                >
                  <Icon className={`w-4.5 h-4.5 ${p.color}`} />
                  <span className="text-[11px] font-medium text-[#E4E4E7] truncate w-full text-center">
                    {p.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
        {results.map((r, i) => (
          <button
            key={r.id}
            type="button"
            onMouseEnter={() => setIdx(i)}
            onClick={r.run}
            className={`w-full px-3.5 py-2 rounded-xl flex items-center justify-between text-left transition-colors ${
              i === idx
                ? "bg-[#FB923C]/16 border border-[#FB923C]/40 text-white"
                : "border border-transparent text-[#D4D4D8] hover:bg-white/[0.04]"
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {r.kind === "calc" ? (
                <Calculator className="w-4 h-4 text-[#FB923C]" />
              ) : r.kind === "setting" ? (
                <Settings className="w-4 h-4 text-[#FB923C]" />
              ) : r.kind === "file" ? (
                <FolderOpen className="w-4 h-4 text-[#E4E4E7]" />
              ) : r.kind === "web" ? (
                <Globe className="w-4 h-4 text-[#FB923C]" />
              ) : (
                <AppWindow className="w-4 h-4 text-[#FB923C]" />
              )}
              <div className="min-w-0">
                <div className="text-[13px] font-medium truncate">{r.title}</div>
                <div className="text-[11px] text-[#71717A] truncate">{r.sub}</div>
              </div>
            </div>
            <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-white/[0.06] text-[#A1A1AA] shrink-0 ml-2">
              {r.badge}
            </span>
          </button>
        ))}
      </div>

      <div className="px-4 py-2.5 border-t border-white/[0.08] bg-black/40 flex items-center justify-between gap-2 text-[11.5px]">
        <button
          type="button"
          data-testid="spotlight-settings-btn"
          onClick={() => {
            api.focusMainModule("shell").catch(() => {});
            closeSelf();
          }}
          className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[#D4D4D8] flex items-center gap-1.5"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#FB923C]" /> Cài đặt
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="spotlight-lock-btn"
            title="Khóa màn hình (Super+L / Alt+L)"
            onClick={() => {
              closeSelf();
              api.openLockCurtain().catch(() => {});
            }}
            className="w-8 h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[#FAFAFA] flex items-center justify-center"
          >
            <Lock className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="spotlight-sleep-btn"
            title="Ngủ"
            onClick={() => handlePowerClick("sleep")}
            className="w-8 h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[#FB923C] flex items-center justify-center"
          >
            <Moon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="spotlight-restart-btn"
            title="Khởi động lại"
            onClick={() => handlePowerClick("restart")}
            className={`h-8 rounded-lg flex items-center justify-center gap-1 transition-colors ${
              confirmPower === "restart"
                ? "px-2.5 bg-[#FB923C]/25 text-[#FDBA74] border border-[#FB923C]/50"
                : "w-8 bg-white/[0.05] hover:bg-white/[0.1] text-[#D4D4D8]"
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {confirmPower === "restart" && <span className="text-[11px]">Xác nhận</span>}
          </button>
          <button
            type="button"
            data-testid="spotlight-shutdown-btn"
            title="Tắt máy"
            onClick={() => handlePowerClick("shutdown")}
            className={`h-8 rounded-lg flex items-center justify-center gap-1 transition-colors ${
              confirmPower === "shutdown"
                ? "px-2.5 bg-[#F87171]/30 text-[#FECACA] border border-[#F87171]/55"
                : "w-8 bg-[#F87171]/14 hover:bg-[#F87171]/25 text-[#F87171]"
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            {confirmPower === "shutdown" && <span className="text-[11px]">Xác nhận</span>}
          </button>
        </div>
      </div>
    </div>
  );
}
