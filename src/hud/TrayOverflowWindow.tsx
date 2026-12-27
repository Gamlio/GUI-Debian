import { listen } from "@tauri-apps/api/event";
import { Activity, AppWindow, ExternalLink, RefreshCw, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import type { BackgroundAppItem } from "../lib/types";

function formatRam(mb: number): string {
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${Math.round(mb)} MB`;
}

export function TrayOverflowWindow() {
  const [apps, setApps] = useState<BackgroundAppItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [quitting, setQuitting] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.listBackgroundApps();
      setApps(list);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    let unlisten: (() => void) | undefined;
    try {
      listen("tray_overflow-opened", refresh)
        .then((fn) => {
          unlisten = fn;
        })
        .catch(() => {});
    } catch {
      // browser preview
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") api.hideTrayOverflow().catch(() => {});
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      unlisten?.();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [refresh]);

  const totalMb = apps.reduce((sum, a) => sum + a.ramMb, 0);

  const handleOpenApp = (app: BackgroundAppItem) => {
    if (app.hwnd) {
      api.activateWindow(app.hwnd).catch(() => {});
    } else if (app.exePath) {
      api.launchTarget(app.exePath).catch(() => {});
    }
    api.hideTrayOverflow().catch(() => {});
  };

  const handleQuit = async (e: React.MouseEvent, app: BackgroundAppItem) => {
    e.stopPropagation();
    setQuitting(app.exeName);
    try {
      await api.quitBackgroundApp(app.exeName);
      setApps((prev) => prev.filter((x) => x.exeName !== app.exeName));
      setTimeout(() => refresh(), 350);
    } catch {
      // ignore
    } finally {
      setQuitting(null);
    }
  };

  return (
    <div className="w-full h-full rounded-2xl bg-[#0A0A0D]/[0.97] border border-white/[0.14] border-b-[#34D399]/45 flex flex-col overflow-hidden select-none">
      <div className="px-3.5 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#34D399] shadow-[0_0_8px_#34D399]" />
          <span className="text-[12.5px] font-semibold text-[#FAFAFA]">
            Chạy ngầm · {apps.length}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[10.5px] text-[#FB923C] tabular px-1.5 py-0.5 rounded-md bg-white/[0.05]">
            {formatRam(totalMb)}
          </span>
          <button
            type="button"
            data-testid="tray-refresh-btn"
            onClick={refresh}
            title="Làm mới"
            className="w-6 h-6 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[#FB923C]" : ""}`} />
          </button>
          <button
            type="button"
            data-testid="tray-close-btn"
            onClick={() => api.hideTrayOverflow().catch(() => {})}
            title="Đóng"
            className="w-6 h-6 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {apps.length === 0 ? (
          <div className="h-full flex items-center justify-center text-[12px] text-[#71717A]">
            Không có ứng dụng chạy ngầm
          </div>
        ) : (
          apps.map((app) => (
            <div
              key={app.exeName}
              onClick={() => handleOpenApp(app)}
              className="group px-2.5 py-2 rounded-xl bg-white/[0.025] hover:bg-white/[0.07] border border-white/[0.06] hover:border-[#FB923C]/35 flex items-center justify-between gap-2 cursor-pointer transition-all"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center shrink-0 overflow-hidden">
                  {app.iconDataUri ? (
                    <img
                      src={app.iconDataUri}
                      alt={app.name}
                      className="w-[18px] h-[18px] object-contain"
                      draggable={false}
                    />
                  ) : (
                    <AppWindow className="w-4 h-4 text-[#FB923C]" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[12.5px] font-medium text-[#FAFAFA] truncate">
                      {app.name}
                    </span>
                    {app.isTrayOnly && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#34D399] shrink-0" />
                    )}
                  </div>
                  <div className="font-mono text-[10px] text-[#71717A] tabular">
                    {formatRam(app.ramMb)}
                    {app.processCount > 1 ? ` · ×${app.processCount}` : ""}
                  </div>
                </div>
              </div>

              <button
                type="button"
                data-testid={`tray-quit-${app.exeName}`}
                disabled={quitting === app.exeName}
                onClick={(e) => handleQuit(e, app)}
                title={`Đóng ${app.name}`}
                className="w-6 h-6 rounded-lg text-[#71717A] hover:text-[#F87171] hover:bg-[#F87171]/15 flex items-center justify-center shrink-0 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))
        )}
      </div>

      <div className="px-3 py-2 border-t border-white/[0.08] bg-black/40 flex items-center justify-between gap-2 text-[11px]">
        <button
          type="button"
          data-testid="tray-taskmgr-btn"
          onClick={() => {
            api.focusMainModule("taskmgr").catch(() => {});
            api.hideTrayOverflow().catch(() => {});
          }}
          className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[#D4D4D8] hover:text-white flex items-center gap-1.5 transition-colors"
        >
          <Activity className="w-3.5 h-3.5 text-[#FB923C]" />
          Task Manager
        </button>

        <button
          type="button"
          data-testid="tray-native-btn"
          onClick={() => api.openNativeTray().catch(() => {})}
          className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[#A1A1AA] hover:text-white flex items-center gap-1.5 transition-colors"
        >
          <ExternalLink className="w-3 h-3 text-[#FB923C]" />
          Khay gốc
        </button>
      </div>
    </div>
  );
}
