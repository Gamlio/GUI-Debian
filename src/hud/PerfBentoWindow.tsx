import { listen } from "@tauri-apps/api/event";
import {
  BatteryCharging,
  BookOpen,
  Code2,
  Coffee,
  Cpu,
  ExternalLink,
  Film,
  Gamepad2,
  Keyboard,
  Monitor,
  Play,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import {
  CPU_GOVERNORS,
  DISPLAY_COLOR_PRESETS,
  EQ_PRESETS,
  POWER_PROFILES,
} from "../lib/perfPresets";
import type { LinuxPerfConfig, LinuxPerfTelemetry } from "../lib/types";

function scenarioIcon(icon: string) {
  switch (icon) {
    case "gamepad":
      return Gamepad2;
    case "code":
      return Code2;
    case "book":
      return BookOpen;
    case "coffee":
      return Coffee;
    case "film":
      return Film;
    default:
      return Zap;
  }
}

/**
 * Universal Debian Floating Performance Bento (Works on ANY PC/Laptop — ZERO ASUS dependency!)
 */
export function PerfBentoWindow() {
  const [cfg, setCfg] = useState<LinuxPerfConfig | null>(null);
  const [tel, setTel] = useState<LinuxPerfTelemetry | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2400);
  };

  const pull = useCallback(() => {
    api.perfGetConfig().then(setCfg).catch(() => {});
    api.perfGetTelemetry().then(setTel).catch(() => {});
  }, []);

  useEffect(() => {
    pull();
    const id = setInterval(() => {
      api.perfGetTelemetry().then(setTel).catch(() => {});
    }, 2000);

    let unlisten: (() => void) | undefined;
    try {
      listen("perf_bento-opened", pull)
        .then((fn) => {
          unlisten = fn;
        })
        .catch(() => {});
    } catch {
      // browser preview
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") api.hidePerfBento().catch(() => {});
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearInterval(id);
      unlisten?.();
      window.removeEventListener("keydown", onKey);
    };
  }, [pull]);

  const applyScenario = async (id: string, name: string) => {
    setBusyId(id);
    try {
      const next = await api.perfApplyScenario(id);
      setCfg(next);
      flash(`Đã chuyển: ${name}`);
      setTimeout(() => api.perfGetTelemetry().then(setTel).catch(() => {}), 300);
    } catch (e) {
      flash(String(e));
    } finally {
      setBusyId(null);
    }
  };

  const openFullStudio = () => {
    api.hidePerfBento().catch(() => {});
    api.focusMainModule("perf").catch(() => {});
  };

  const activeScenario =
    cfg?.scenarios.find((s) => s.id === cfg.activeScenarioId) ?? cfg?.scenarios[0];
  const quickColors = ["cinema", "fps", "coding", "night_book", "srgb"];
  const quickEqs = ["flat", "cinema", "fps", "night"];

  return (
    <div className="w-full h-full rounded-[22px] bg-[#0A0A0D]/[0.97] border border-white/[0.14] border-b-[#FB923C]/45 flex flex-col overflow-hidden select-none p-4 gap-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#FB923C] text-[#09090B] flex items-center justify-center shrink-0">
            <Zap className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="text-[14.5px] font-bold text-white flex items-center gap-2">
              <span>Hiệu năng · Chủ nhân</span>
              {toast && (
                <span className="text-[11px] font-medium text-[#FB923C] truncate">{toast}</span>
              )}
            </div>
            <div className="font-mono text-[11px] text-[#A1A1AA] tabular truncate">
              CPU {tel && tel.cpuTempC > 0 ? `${Math.round(tel.cpuTempC)}°C` : "—"} (
              {tel?.cpuGovernor || "schedutil"}) · {tel?.gpuName || "GPU"}{" "}
              {tel && tel.gpuTempC > 0 ? `${Math.round(tel.gpuTempC)}°C` : ""} ·{" "}
              {tel?.refreshHz ?? 60}Hz
              {tel?.hasBattery ? ` · Pin ${tel.batteryPercent}%` : ""}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {activeScenario && activeScenario.tabs.length > 0 && (
            <button
              type="button"
              data-testid="bento-open-tabs"
              onClick={() =>
                api
                  .perfOpenScenarioTabs(activeScenario.id)
                  .then((n) => flash(`Đã mở ${n} tab`))
                  .catch(() => {})
              }
              className="h-8 px-3 rounded-xl bg-[#FB923C]/16 hover:bg-[#FB923C]/28 border border-[#FB923C]/40 text-[#FDBA74] text-[11.5px] font-semibold flex items-center gap-1.5"
            >
              <Play className="w-3 h-3" /> Mở bộ Tab
            </button>
          )}
          <button
            type="button"
            data-testid="bento-open-studio"
            onClick={openFullStudio}
            className="h-8 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[#FAFAFA] text-[11.5px] font-medium flex items-center gap-1.5"
          >
            Mở đầy đủ <ExternalLink className="w-3 h-3 text-[#FB923C]" />
          </button>
          <button
            type="button"
            data-testid="bento-close-btn"
            onClick={() => api.hidePerfBento().catch(() => {})}
            className="w-8 h-8 rounded-xl text-[#A1A1AA] hover:text-white hover:bg-white/[0.08] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 5 Universal Scenarios */}
      <div className="grid grid-cols-5 gap-2">
        {(cfg?.scenarios ?? []).slice(0, 5).map((sc) => {
          const Icon = scenarioIcon(sc.icon);
          const active = cfg?.activeScenarioId === sc.id;
          return (
            <button
              key={sc.id}
              type="button"
              data-testid={`bento-scenario-${sc.id}`}
              disabled={busyId === sc.id}
              onClick={() => applyScenario(sc.id, sc.name)}
              className={`px-3 py-2.5 rounded-xl border text-left transition-all ${
                active
                  ? "bg-[#FB923C]/18 border-[#FB923C]/55 text-white"
                  : "bg-white/[0.03] hover:bg-white/[0.07] border-white/[0.08] text-[#D4D4D8]"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <Icon className={`w-4 h-4 ${active ? "text-[#FB923C]" : "text-[#A1A1AA]"}`} />
                <span className="font-mono text-[9.5px] text-[#71717A]">
                  {sc.hotkeySlot ? `^!${sc.hotkeySlot}` : ""}
                </span>
              </div>
              <div className="text-[12px] font-semibold mt-1.5 truncate">{sc.name}</div>
              <div className="text-[10px] text-[#A1A1AA] truncate mt-0.5">{sc.subtitle}</div>
            </button>
          );
        })}
      </div>

      {/* 2x2 Universal Bento Grid */}
      <div className="flex-1 min-h-0 grid grid-cols-2 gap-2.5">
        {/* Card 1: Universal Power & CPU */}
        <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex flex-col justify-between gap-2.5 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[12.5px] font-semibold text-white flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-[#FB923C]" /> Nguồn & CPU
            </span>
            <button
              type="button"
              data-testid="bento-turbo-toggle"
              onClick={() => {
                if (!cfg) return;
                api
                  .perfSetPowerTuning(
                    cfg.governor,
                    !cfg.turboBoost,
                    cfg.maxCpuPct,
                    cfg.batteryLimit
                  )
                  .then((next) => {
                    setCfg(next);
                    flash(next.turboBoost ? "Turbo Boost: Bật" : "Turbo Boost: Tắt");
                  })
                  .catch(() => {});
              }}
              className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-medium border ${
                cfg?.turboBoost
                  ? "bg-[#FB923C]/18 border-[#FB923C]/45 text-[#FDBA74]"
                  : "bg-white/[0.04] border-white/[0.08] text-[#A1A1AA]"
              }`}
            >
              Turbo: {cfg?.turboBoost ? "Bật" : "Tắt"}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {POWER_PROFILES.map((p) => (
              <button
                key={p.id}
                type="button"
                data-testid={`bento-profile-${p.id}`}
                onClick={() =>
                  api
                    .perfSetPowerProfile(p.id)
                    .then((next) => {
                      setCfg(next);
                      flash(`Nguồn → ${p.name}`);
                    })
                    .catch(() => {})
                }
                className={`h-8 rounded-xl text-[11.5px] border transition-colors ${
                  cfg?.powerProfile === p.id
                    ? "bg-[#FB923C]/20 border-[#FB923C]/50 text-[#FDBA74] font-semibold"
                    : "bg-white/[0.035] hover:bg-white/[0.08] border-white/[0.08] text-[#D4D4D8]"
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5">
              <BatteryCharging className="w-3.5 h-3.5 text-[#34D399]" />
              <span className="text-[#A1A1AA]">Sạc pin:</span>
              {[60, 80, 100].map((lim) => (
                <button
                  key={lim}
                  type="button"
                  onClick={() => {
                    if (!cfg) return;
                    api
                      .perfSetPowerTuning(cfg.governor, cfg.turboBoost, cfg.maxCpuPct, lim)
                      .then((next) => {
                        setCfg(next);
                        flash(`Giới hạn sạc ${lim}%`);
                      })
                      .catch(() => {});
                  }}
                  className={`px-2 py-0.5 rounded-md font-mono text-[10.5px] border ${
                    cfg?.batteryLimit === lim
                      ? "bg-[#34D399]/16 border-[#34D399]/42 text-[#34D399] font-semibold"
                      : "bg-white/[0.04] border-white/[0.08] text-[#A1A1AA] hover:text-white"
                  }`}
                >
                  {lim}%
                </button>
              ))}
            </div>
            <span className="font-mono text-[10.5px] text-[#71717A]">{cfg?.governor}</span>
          </div>
        </div>

        {/* Card 2: Display Refresh Rate & Color (xrandr) */}
        <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex flex-col justify-between gap-2.5 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[12.5px] font-semibold text-white flex items-center gap-1.5">
              <Monitor className="w-3.5 h-3.5 text-[#FB923C]" /> Màn hình & Màu
            </span>
            <span className="font-mono text-[11px] text-[#FB923C] tabular">
              {tel?.refreshHz ?? 60}Hz · {cfg?.color.kelvin ?? 6500}K
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {(tel?.supportedHz ?? [60]).slice(-4).map((hz) => (
              <button
                key={hz}
                type="button"
                onClick={() =>
                  api
                    .perfSetRefreshRate(hz)
                    .then((applied) => {
                      flash(`Màn hình ${applied}Hz`);
                      api.perfGetTelemetry().then(setTel).catch(() => {});
                    })
                    .catch(() => {})
                }
                className={`px-2.5 h-7 rounded-lg font-mono text-[11px] border ${
                  tel?.refreshHz === hz
                    ? "bg-[#FB923C]/20 border-[#FB923C]/50 text-white font-semibold"
                    : "bg-white/[0.035] hover:bg-white/[0.08] border-white/[0.08] text-[#A1A1AA]"
                }`}
              >
                {hz}Hz
              </button>
            ))}
            <button
              type="button"
              onClick={() =>
                api
                  .perfResetColorGrade()
                  .then((next) => {
                    setCfg(next);
                    flash("Về 6500K gốc");
                  })
                  .catch(() => {})
              }
              className="ml-auto px-2.5 h-7 rounded-lg text-[11px] border bg-white/[0.035] hover:bg-white/[0.08] border-white/[0.08] text-[#D4D4D8]"
            >
              6500K gốc
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {DISPLAY_COLOR_PRESETS.filter((p) => quickColors.includes(p.id)).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  api
                    .perfApplyColorGrade(preset.params)
                    .then((next) => {
                      setCfg(next);
                      flash(`Màu: ${preset.name}`);
                    })
                    .catch(() => {})
                }
                className={`px-2 py-1 rounded-lg text-[10.5px] border ${
                  cfg?.color.presetId === preset.id
                    ? "bg-[#FB923C]/20 border-[#FB923C]/48 text-white font-semibold"
                    : "bg-white/[0.03] hover:bg-white/[0.08] border-white/[0.08] text-[#D4D4D8]"
                }`}
              >
                {preset.name}
              </button>
            ))}
          </div>
        </div>

        {/* Card 3: Universal CPU Governor & Keyboard Backlight */}
        <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex flex-col justify-between gap-2.5 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[12.5px] font-semibold text-white flex items-center gap-1.5">
              <Keyboard className="w-3.5 h-3.5 text-[#FB923C]" /> Đèn phím & Governor
            </span>
            <div className="flex items-center gap-1">
              {[0, 1, 2, 3].map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => {
                    if (!cfg) return;
                    api
                      .perfApplyKeyboard({ ...cfg.keyboard, brightness: lvl })
                      .then((next) => {
                        setCfg(next);
                        flash(lvl === 0 ? "Tắt đèn phím" : `Đèn phím ${lvl}/3`);
                      })
                      .catch(() => {});
                  }}
                  className={`px-2 py-0.5 rounded-md font-mono text-[10.5px] border ${
                    cfg?.keyboard.brightness === lvl
                      ? "bg-[#FB923C]/22 border-[#FB923C]/50 text-[#FDBA74] font-semibold"
                      : "bg-white/[0.04] border-white/[0.08] text-[#A1A1AA]"
                  }`}
                >
                  {lvl === 0 ? "Tắt" : `${lvl}/3`}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {CPU_GOVERNORS.map((gov) => (
              <button
                key={gov.id}
                type="button"
                onClick={() => {
                  if (!cfg) return;
                  api
                    .perfSetPowerTuning(gov.id, cfg.turboBoost, cfg.maxCpuPct, cfg.batteryLimit)
                    .then((next) => {
                      setCfg(next);
                      flash(`Governor → ${gov.id}`);
                    })
                    .catch(() => {});
                }}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] border text-left truncate ${
                  cfg?.governor === gov.id
                    ? "bg-[#FB923C]/18 border-[#FB923C]/48 text-white font-semibold"
                    : "bg-white/[0.03] hover:bg-white/[0.08] border-white/[0.08] text-[#D4D4D8]"
                }`}
              >
                {gov.name}
              </button>
            ))}
          </div>
        </div>

        {/* Card 4: PipeWire Audio EQ & Auto-Game */}
        <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex flex-col justify-between gap-2.5 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[12.5px] font-semibold text-white flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-[#FB923C]" /> Âm thanh & Tự động
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10.5px] border ${
                cfg?.autoSwitchGames
                  ? "bg-[#34D399]/16 border-[#34D399]/38 text-[#34D399]"
                  : "bg-white/[0.04] border-white/[0.08] text-[#A1A1AA]"
              }`}
            >
              Auto-Game: {cfg?.autoSwitchGames ? "Bật" : "Tắt"}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {EQ_PRESETS.filter((p) => quickEqs.includes(p.id)).map((eq) => (
              <button
                key={eq.id}
                type="button"
                onClick={() =>
                  api
                    .audioApplyEq(eq.id, eq.bands)
                    .then(() => {
                      setCfg((c) => (c ? { ...c, eqPreset: eq.id, eqBandsDb: eq.bands } : c));
                      flash(`EQ → ${eq.name}`);
                    })
                    .catch(() => {})
                }
                className={`h-8 rounded-xl text-[11px] border ${
                  cfg?.eqPreset === eq.id
                    ? "bg-[#FB923C]/20 border-[#FB923C]/48 text-white font-semibold"
                    : "bg-white/[0.035] hover:bg-white/[0.08] border-white/[0.08] text-[#D4D4D8]"
                }`}
              >
                {eq.name}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => api.audioOpenMixer().catch(() => {})}
                className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[#D4D4D8]"
              >
                pavucontrol ↗
              </button>
              <button
                type="button"
                onClick={() => api.audioOpenEq().catch(() => {})}
                className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[#D4D4D8]"
              >
                EasyEffects ↗
              </button>
            </div>
            <button
              type="button"
              onClick={openFullStudio}
              className="text-[#FB923C] hover:underline font-medium"
            >
              Mixer & EQ →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
