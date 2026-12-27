import {
  BatteryCharging,
  BookOpen,
  Code2,
  Cpu,
  ExternalLink,
  Film,
  Flame,
  Gamepad2,
  Gauge,
  Globe,
  Keyboard,
  Mic,
  MicOff,
  Monitor,
  Plus,
  RotateCcw,
  Sliders,
  Sparkles,
  Sun,
  Thermometer,
  Trash2,
  Volume2,
  VolumeX,
  Wind,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import {
  CPU_GOVERNORS,
  DISPLAY_COLOR_PRESETS,
  EQ_FREQS,
  EQ_PRESETS,
  POWER_PROFILES,
} from "../lib/perfPresets";
import type {
  AudioStudioSnapshot,
  ColorGradeParams,
  LinuxPerfConfig,
  LinuxPerfTelemetry,
} from "../lib/types";

type SubTab = "power" | "display" | "audio" | "keyboard" | "auto";

const KBD_EFFECTS = [
  { id: 0, name: "Tĩnh" },
  { id: 1, name: "Nhịp thở" },
  { id: 2, name: "Chu kỳ màu" },
];

function scenarioIcon(name: string, className = "w-4 h-4") {
  switch (name) {
    case "film":
      return <Film className={className} />;
    case "code":
      return <Code2 className={className} />;
    case "gamepad":
      return <Gamepad2 className={className} />;
    case "book":
      return <BookOpen className={className} />;
    case "flame":
      return <Flame className={className} />;
    default:
      return <Sparkles className={className} />;
  }
}

function tempColor(c: number) {
  if (c <= 0) return "text-[#9CA3AF]";
  if (c >= 86) return "text-[#F87171]";
  if (c >= 74) return "text-[#FB923C]";
  return "text-[#34D399]";
}

/**
 * Universal Debian Linux Hardware Performance Suite (Style 5 — Zen Notch)
 * Works on ANY PC/Laptop (Intel/AMD/NVIDIA/Mesa) — ZERO vendor/ASUS lock-in.
 */
export function PerformanceView() {
  const [cfg, setCfg] = useState<LinuxPerfConfig | null>(null);
  const [tel, setTel] = useState<LinuxPerfTelemetry | null>(null);
  const [audioSnap, setAudioSnap] = useState<AudioStudioSnapshot | null>(null);
  const [tab, setTab] = useState<SubTab>("power");
  const [toast, setToast] = useState<string | null>(null);

  const [newTabTitle, setNewTabTitle] = useState("");
  const [newTabUrl, setNewTabUrl] = useState("");
  const [newGameProc, setNewGameProc] = useState("");
  const [creatingScenario, setCreatingScenario] = useState(false);
  const [newScenName, setNewScenName] = useState("");

  const colorDebounce = useRef<number | null>(null);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  useEffect(() => {
    let alive = true;
    api
      .perfGetConfig()
      .then((c) => {
        if (alive) setCfg(c);
      })
      .catch(() => {});

    const poll = () => {
      api
        .perfGetTelemetry()
        .then((t) => {
          if (alive) setTel(t);
        })
        .catch(() => {});
    };
    poll();
    const id = setInterval(poll, 2200);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (tab !== "audio") return;
    let alive = true;
    const poll = () => {
      api
        .audioStudioSnapshot()
        .then((s) => {
          if (alive) setAudioSnap(s);
        })
        .catch(() => {});
    };
    poll();
    const id = setInterval(poll, 1400);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [tab]);

  const activeScenario = useMemo(() => {
    if (!cfg) return null;
    return cfg.scenarios.find((s) => s.id === cfg.activeScenarioId) ?? cfg.scenarios[0] ?? null;
  }, [cfg]);

  const updateColorDebounced = (next: ColorGradeParams) => {
    if (!cfg) return;
    setCfg({ ...cfg, color: next });
    if (colorDebounce.current) window.clearTimeout(colorDebounce.current);
    colorDebounce.current = window.setTimeout(() => {
      api.perfApplyColorGrade(next).then(setCfg).catch(() => {});
    }, 80);
  };

  const applyScenario = async (id: string) => {
    try {
      const next = await api.perfApplyScenario(id);
      setCfg(next);
      const sc = next.scenarios.find((s) => s.id === id);
      flash(`Đã kích hoạt: ${sc?.name ?? id}`);
    } catch (e) {
      flash(`Lỗi: ${String(e)}`);
    }
  };

  const applyProfile = async (profile: number) => {
    try {
      const next = await api.perfSetPowerProfile(profile);
      setCfg(next);
      flash(`Nguồn: ${POWER_PROFILES.find((p) => p.id === profile)?.name ?? profile}`);
    } catch (e) {
      flash(`Lỗi: ${String(e)}`);
    }
  };

  const applyTuning = async (
    governor: string,
    turboBoost: boolean,
    maxCpuPct: number,
    batteryLimit: number
  ) => {
    try {
      const next = await api.perfSetPowerTuning(governor, turboBoost, maxCpuPct, batteryLimit);
      setCfg(next);
      flash(`CPU ${governor} · Turbo ${turboBoost ? "Bật" : "Tắt"} · ${maxCpuPct}%`);
    } catch (e) {
      flash(`Lỗi: ${String(e)}`);
    }
  };

  const supportedHz = tel?.supportedHz?.length ? tel.supportedHz : [60, 120, 144];

  return (
    <div className="h-full flex flex-col gap-3.5 overflow-hidden select-none">
      {/* Top Bar: Universal Hardware Info + Toast */}
      <div className="flex items-center justify-between gap-3 shrink-0 flex-wrap">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="px-3 py-1.5 rounded-full bg-[#FB923C]/12 border border-[#FB923C]/35 text-[12px] font-semibold text-[#FDBA74] flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-[#FB923C]" />
            <span>Hiệu năng hệ thống</span>
          </div>
          <span className="text-[11.5px] text-[#9CA3AF] truncate max-w-[340px]">
            {tel?.cpuModel || "Debian Linux"} {tel?.gpuName ? `· ${tel.gpuName}` : ""}
          </span>
          {tel?.autoSwitchedGame && (
            <span className="px-2.5 py-0.5 rounded-full bg-[#34D399]/14 border border-[#34D399]/35 text-[11px] text-[#34D399]">
              Tự bật: {tel.autoSwitchedGame}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {toast && (
            <span
              data-testid="perf-toast"
              className="px-3 py-1 rounded-full bg-[#FB923C]/15 border border-[#FB923C]/35 text-[11.5px] text-[#FED7AA]"
            >
              {toast}
            </span>
          )}
          {activeScenario && activeScenario.tabs.some((t) => t.enabled) && (
            <button
              type="button"
              data-testid="perf-open-tabs-btn"
              onClick={() => {
                api
                  .perfOpenScenarioTabs(activeScenario.id)
                  .then((n) => flash(`Đã mở ${n} tab`))
                  .catch(() => {});
              }}
              className="h-7 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.09] text-[11.5px] text-[#E5E7EB] flex items-center gap-1.5"
            >
              <ExternalLink className="w-3 h-3 text-[#FB923C]" />
              Mở Tab
            </button>
          )}
          <button
            type="button"
            data-testid="perf-new-scenario-btn"
            onClick={() => setCreatingScenario((v) => !v)}
            className="h-7 px-3 rounded-full bg-[#FB923C]/16 hover:bg-[#FB923C]/26 border border-[#FB923C]/35 text-[11.5px] text-[#FDBA74] flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Kịch bản
          </button>
        </div>
      </div>

      {/* Create Custom Scenario Drawer */}
      {creatingScenario && cfg && (
        <div className="p-3 rounded-2xl bg-white/[0.035] border border-[#FB923C]/35 flex items-center gap-2 shrink-0">
          <input
            value={newScenName}
            data-testid="perf-new-scenario-input"
            onChange={(e) => setNewScenName(e.target.value)}
            placeholder="Tên kịch bản mới (vd: Render Video, Biên dịch Rust...)"
            className="flex-1 h-8 px-3 rounded-xl bg-black/45 border border-white/[0.1] text-[12px] text-white outline-none"
          />
          <button
            type="button"
            data-testid="perf-new-scenario-save"
            onClick={() => {
              const name = newScenName.trim();
              if (!name) return;
              const id = `custom_${Date.now()}`;
              api
                .perfUpsertScenario({
                  id,
                  name,
                  subtitle: `${POWER_PROFILES.find((p) => p.id === cfg.powerProfile)?.name ?? "Cân bằng"} · ${cfg.governor}`,
                  icon: "sparkles",
                  hotkeySlot: 0,
                  powerProfile: cfg.powerProfile,
                  governor: cfg.governor,
                  turboBoost: cfg.turboBoost,
                  maxCpuPct: cfg.maxCpuPct,
                  refreshHz: tel?.refreshHz ?? 60,
                  brightness: tel?.brightness ?? 80,
                  color: cfg.color,
                  eqPreset: cfg.eqPreset,
                  kbBrightness: cfg.keyboard.brightness,
                  autoOpenTabs: false,
                  tabs: [],
                })
                .then((next) => {
                  setCfg(next);
                  setNewScenName("");
                  setCreatingScenario(false);
                  flash(`Đã lưu kịch bản "${name}"`);
                })
                .catch((e) => flash(String(e)));
            }}
            className="h-8 px-3.5 rounded-xl bg-[#FB923C] text-[#050507] text-[12px] font-bold"
          >
            Lưu cấu hình hiện tại
          </button>
        </div>
      )}

      {/* 5 Scenario Cards */}
      <div className="grid grid-cols-5 gap-2.5 shrink-0">
        {(cfg?.scenarios ?? []).map((sc) => {
          const active = cfg?.activeScenarioId === sc.id;
          return (
            <div
              key={sc.id}
              data-testid={`perf-scenario-${sc.id}`}
              onClick={() => applyScenario(sc.id)}
              className={`group relative p-3 rounded-2xl border cursor-pointer transition-all ${
                active
                  ? "bg-gradient-to-br from-[#FB923C]/18 to-[#FB923C]/5 border-[#FB923C]/55 shadow-[0_8px_28px_rgba(251,146,60,0.16)]"
                  : "bg-white/[0.025] border-white/[0.07] hover:bg-white/[0.05] hover:border-white/[0.15]"
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <div
                  className={`w-7 h-7 rounded-xl flex items-center justify-center ${
                    active
                      ? "bg-[#FB923C] text-[#050507]"
                      : "bg-white/[0.06] text-[#D1D5DB] group-hover:text-white"
                  }`}
                >
                  {scenarioIcon(sc.icon, "w-3.5 h-3.5")}
                </div>
                {sc.hotkeySlot > 0 ? (
                  <span className="font-mono text-[9.5px] px-1.5 py-0.5 rounded bg-white/[0.06] text-[#9CA3AF]">
                    ^{sc.hotkeySlot}
                  </span>
                ) : (
                  <button
                    type="button"
                    data-testid={`perf-delete-scenario-${sc.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      api.perfDeleteScenario(sc.id).then(setCfg).catch(() => {});
                    }}
                    className="p-1 rounded hover:bg-[#F87171]/20 text-[#9CA3AF] hover:text-[#F87171]"
                    title="Xóa kịch bản"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
              <div className="text-[12.5px] font-semibold text-[#FAFAFA] truncate">{sc.name}</div>
              <div className="text-[10.5px] text-[#8B93A3] truncate mt-0.5">{sc.subtitle}</div>
            </div>
          );
        })}
      </div>

      {/* Live Universal Telemetry Strip */}
      <div className="grid grid-cols-4 gap-2.5 shrink-0">
        <div className="px-3.5 py-2.5 rounded-2xl bg-white/[0.025] border border-white/[0.07]">
          <div className="flex items-center justify-between text-[10.5px] text-[#8B93A3]">
            <span className="flex items-center gap-1">
              <Cpu className="w-3 h-3 text-[#FB923C]" /> CPU
            </span>
            <span className="font-mono text-[10px] text-[#9CA3AF]">
              {tel?.cpuGovernor || cfg?.governor || "schedutil"}
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className={`font-mono text-[20px] font-bold ${tempColor(tel?.cpuTempC ?? 0)}`}>
              {tel && tel.cpuTempC > 0 ? `${tel.cpuTempC}°C` : "—"}
            </span>
            <span className="font-mono text-[10.5px] text-[#9CA3AF]">
              Turbo {cfg?.turboBoost ? "Bật" : "Tắt"}
            </span>
          </div>
        </div>

        <div className="px-3.5 py-2.5 rounded-2xl bg-white/[0.025] border border-white/[0.07]">
          <div className="flex items-center justify-between text-[10.5px] text-[#8B93A3]">
            <span className="flex items-center gap-1">
              <Thermometer className="w-3 h-3 text-[#FB923C]" /> GPU
            </span>
            <span className="font-mono text-[10px] text-[#9CA3AF]">
              {tel && tel.gpuPowerW > 0 ? `${tel.gpuPowerW.toFixed(0)}W` : "DRM"}
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className={`font-mono text-[20px] font-bold ${tempColor(tel?.gpuTempC ?? 0)}`}>
              {tel && tel.gpuTempC > 0 ? `${tel.gpuTempC}°C` : "—"}
            </span>
            <span className="text-[10.5px] text-[#9CA3AF] truncate max-w-[110px]">
              {tel?.gpuName || "Đồ họa"}
            </span>
          </div>
        </div>

        <div className="px-3.5 py-2.5 rounded-2xl bg-white/[0.025] border border-white/[0.07]">
          <div className="flex items-center justify-between text-[10.5px] text-[#8B93A3]">
            <span className="flex items-center gap-1">
              <Wind className="w-3 h-3 text-[#34D399]" /> Quạt & Pin
            </span>
            <span className="font-mono text-[10px] text-[#34D399]">
              {tel?.hasBattery ? `${tel.batteryPercent}%` : "Nguồn AC"}
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="font-mono text-[18px] font-bold text-[#FAFAFA]">
              {tel && tel.fanRpm > 0 ? `${tel.fanRpm} RPM` : "Tự động"}
            </span>
            <span className="font-mono text-[10.5px] text-[#9CA3AF]">
              {tel?.isCharging ? "Đang sạc" : tel?.hasBattery ? "Pin" : "Desktop"}
            </span>
          </div>
        </div>

        <div className="px-3.5 py-2.5 rounded-2xl bg-white/[0.025] border border-white/[0.07]">
          <div className="flex items-center justify-between text-[10.5px] text-[#8B93A3]">
            <span className="flex items-center gap-1">
              <Monitor className="w-3 h-3 text-[#FB923C]" /> Màn hình
            </span>
            <span className="font-mono text-[10px] text-[#9CA3AF]">xrandr</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="font-mono text-[20px] font-bold text-[#FAFAFA]">
              {tel?.refreshHz ?? 60} Hz
            </span>
            <span className="font-mono text-[11px] text-[#FB923C]">
              Sáng {tel?.brightness ?? 80}%
            </span>
          </div>
        </div>
      </div>

      {/* Sub-Tab Selector */}
      <div className="flex items-center gap-1.5 border-b border-white/[0.07] pb-2 shrink-0">
        {(
          [
            ["power", "Nguồn & Nhiệt", Gauge],
            ["display", "Màn hình & Màu", Sun],
            ["audio", "Âm thanh PipeWire", Volume2],
            ["keyboard", "Đèn phím", Keyboard],
            ["auto", "Tự động & Tab", Globe],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              data-testid={`perf-tab-${id}`}
              onClick={() => setTab(id)}
              className={`h-8 px-3.5 rounded-full text-[12px] font-medium flex items-center gap-1.5 transition-colors ${
                active
                  ? "bg-[#FB923C]/18 border border-[#FB923C]/45 text-[#FDBA74]"
                  : "text-[#9CA3AF] hover:text-white hover:bg-white/[0.05] border border-transparent"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          );
        })}
      </div>

      {/* Sub-Tab Content */}
      <div className="flex-1 overflow-y-auto pr-1 space-y-3">
        {/* TAB 1: UNIVERSAL POWER & THERMAL */}
        {tab === "power" && cfg && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* Power Profiles + CPU Governor */}
            <div className="p-4 rounded-2xl bg-white/[0.025] border border-white/[0.07] space-y-4">
              <div>
                <div className="text-[12.5px] font-semibold text-[#FAFAFA] mb-2">
                  Chế độ nguồn (power-profiles-daemon / cpufreq)
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {POWER_PROFILES.map((p) => {
                    const active = cfg.powerProfile === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        data-testid={`perf-profile-${p.id}`}
                        onClick={() => applyProfile(p.id)}
                        className={`py-2.5 px-3 rounded-xl border text-[12px] font-semibold transition-colors ${
                          active
                            ? "bg-[#FB923C]/18 border-[#FB923C]/50 text-[#FDBA74]"
                            : "bg-white/[0.03] border-white/[0.07] text-[#9CA3AF] hover:text-white hover:bg-white/[0.06]"
                        }`}
                      >
                        {p.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-[12px] font-medium text-[#D1D5DB] mb-2">
                  Linux CPU Governor
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {CPU_GOVERNORS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      data-testid={`perf-gov-${g.id}`}
                      onClick={() =>
                        applyTuning(g.id, cfg.turboBoost, cfg.maxCpuPct, cfg.batteryLimit)
                      }
                      className={`py-2 px-3 rounded-xl border text-[11.5px] text-left transition-colors ${
                        cfg.governor === g.id
                          ? "bg-[#34D399]/15 border-[#34D399]/40 text-[#6EE7B7] font-semibold"
                          : "bg-white/[0.025] border-white/[0.07] text-[#9CA3AF] hover:text-white"
                      }`}
                    >
                      {g.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  data-testid="perf-turbo-toggle"
                  onClick={() =>
                    applyTuning(cfg.governor, !cfg.turboBoost, cfg.maxCpuPct, cfg.batteryLimit)
                  }
                  className={`p-3 rounded-xl border flex items-center justify-between text-[12px] ${
                    cfg.turboBoost
                      ? "bg-[#FB923C]/14 border-[#FB923C]/40 text-white"
                      : "bg-white/[0.025] border-white/[0.07] text-[#9CA3AF]"
                  }`}
                >
                  <span>CPU Turbo Boost</span>
                  <span className="font-mono text-[11px] font-bold">
                    {cfg.turboBoost ? "BẬT" : "TẮT"}
                  </span>
                </button>

                <div className="p-3 rounded-xl bg-white/[0.025] border border-white/[0.07]">
                  <div className="flex justify-between text-[11.5px] text-[#D1D5DB] mb-1">
                    <span>Trần xung CPU</span>
                    <span className="font-mono text-[#FB923C]">{cfg.maxCpuPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={40}
                    max={100}
                    step={5}
                    value={cfg.maxCpuPct}
                    onChange={(e) =>
                      applyTuning(
                        cfg.governor,
                        cfg.turboBoost,
                        Number(e.target.value),
                        cfg.batteryLimit
                      )
                    }
                    className="w-full accent-[#FB923C]"
                  />
                </div>
              </div>
            </div>

            {/* Battery Charge Limit + Smart Thermal Policy */}
            <div className="p-4 rounded-2xl bg-white/[0.025] border border-white/[0.07] space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#FAFAFA]">
                    <BatteryCharging className="w-4 h-4 text-[#34D399]" />
                    Giới hạn sạc Pin (Laptop)
                  </div>
                  <span className="font-mono text-[10.5px] text-[#9CA3AF]">
                    {tel?.supportsChargeLimit ? "Hỗ trợ sysfs" : "Tùy phần cứng"}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[60, 80, 100].map((lim) => (
                    <button
                      key={lim}
                      type="button"
                      data-testid={`perf-batt-${lim}`}
                      onClick={() =>
                        applyTuning(cfg.governor, cfg.turboBoost, cfg.maxCpuPct, lim)
                      }
                      className={`py-2 rounded-xl border font-mono text-[12px] font-semibold ${
                        cfg.batteryLimit === lim
                          ? "bg-[#34D399]/16 border-[#34D399]/45 text-[#6EE7B7]"
                          : "bg-white/[0.03] border-white/[0.07] text-[#9CA3AF] hover:text-white"
                      }`}
                    >
                      {lim}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-white/[0.07] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] font-semibold text-[#FAFAFA]">
                    Điều nhiệt thông minh
                  </span>
                  <button
                    type="button"
                    data-testid="perf-thermal-toggle"
                    onClick={() => {
                      const nextPol = {
                        ...cfg.thermalPolicy,
                        smartEnabled: !cfg.thermalPolicy.smartEnabled,
                      };
                      api.perfSetThermalPolicy(nextPol).then(setCfg).catch(() => {});
                    }}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                      cfg.thermalPolicy.smartEnabled
                        ? "bg-[#FB923C]/18 border-[#FB923C]/45 text-[#FDBA74]"
                        : "bg-white/[0.04] border-white/[0.08] text-[#9CA3AF]"
                    }`}
                  >
                    {cfg.thermalPolicy.smartEnabled ? "Đang bật" : "Đang tắt"}
                  </button>
                </div>

                {[
                  {
                    label: "Ngưỡng Cân bằng",
                    val: cfg.thermalPolicy.balancedTempC,
                    min: 55,
                    max: 80,
                    set: (v: number) => ({ ...cfg.thermalPolicy, balancedTempC: v }),
                  },
                  {
                    label: "Ngưỡng Tăng tốc quạt",
                    val: cfg.thermalPolicy.performanceTempC,
                    min: 68,
                    max: 95,
                    set: (v: number) => ({ ...cfg.thermalPolicy, performanceTempC: v }),
                  },
                  {
                    label: "Độ trễ hạ nhiệt (Hysteresis)",
                    val: cfg.thermalPolicy.hysteresisC,
                    min: 2,
                    max: 12,
                    set: (v: number) => ({ ...cfg.thermalPolicy, hysteresisC: v }),
                  },
                ].map((row) => (
                  <div key={row.label} className="space-y-1">
                    <div className="flex justify-between text-[11.5px] text-[#9CA3AF]">
                      <span>{row.label}</span>
                      <span className="font-mono text-white">{row.val}°C</span>
                    </div>
                    <input
                      type="range"
                      min={row.min}
                      max={row.max}
                      value={row.val}
                      onChange={(e) => {
                        const nextPol = row.set(Number(e.target.value));
                        setCfg({ ...cfg, thermalPolicy: nextPol });
                        api.perfSetThermalPolicy(nextPol).then(setCfg).catch(() => {});
                      }}
                      className="w-full accent-[#FB923C]"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: DISPLAY & XRANDR COLOR */}
        {tab === "display" && cfg && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="p-4 rounded-2xl bg-white/[0.025] border border-white/[0.07] space-y-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[12.5px] font-semibold text-[#FAFAFA]">
                    Tần số quét màn hình (xrandr)
                  </span>
                  <span className="font-mono text-[11px] text-[#FB923C]">
                    Hiện tại: {tel?.refreshHz ?? 60} Hz
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {supportedHz.map((hz) => (
                    <button
                      key={hz}
                      type="button"
                      data-testid={`perf-hz-${hz}`}
                      onClick={() => {
                        api
                          .perfSetRefreshRate(hz)
                          .then((v) => flash(`Đã đặt ${v} Hz`))
                          .catch((e) => flash(String(e)));
                      }}
                      className={`px-3.5 py-2 rounded-xl border font-mono text-[12px] font-semibold ${
                        tel?.refreshHz === hz
                          ? "bg-[#FB923C]/18 border-[#FB923C]/50 text-[#FDBA74]"
                          : "bg-white/[0.03] border-white/[0.08] text-[#9CA3AF] hover:text-white"
                      }`}
                    >
                      {hz} Hz
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-[12px] text-[#D1D5DB]">
                  <span>Độ sáng màn hình</span>
                  <span className="font-mono text-[#FB923C]">{tel?.brightness ?? 80}%</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={tel?.brightness ?? 80}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (tel) setTel({ ...tel, brightness: v });
                    api.setBrightness(v).catch(() => {});
                  }}
                  className="w-full accent-[#FB923C]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[12.5px] font-semibold text-[#FAFAFA]">
                    10 Bộ lọc màu & Bảo vệ mắt
                  </span>
                  <button
                    type="button"
                    data-testid="perf-color-reset"
                    onClick={() => {
                      api
                        .perfResetColorGrade()
                        .then((c) => {
                          setCfg(c);
                          flash("Đã khôi phục màu gốc xrandr");
                        })
                        .catch(() => {});
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-[#D1D5DB] flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" /> Mặc định
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {DISPLAY_COLOR_PRESETS.map((p) => {
                    const active = cfg.color.presetId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        data-testid={`perf-color-${p.id}`}
                        onClick={() => {
                          api
                            .perfApplyColorGrade(p.params)
                            .then((c) => {
                              setCfg(c);
                              flash(`Màu: ${p.name}`);
                            })
                            .catch(() => {});
                        }}
                        className={`px-2.5 py-2 rounded-xl border text-left text-[11.5px] transition-colors ${
                          active
                            ? "bg-[#FB923C]/16 border-[#FB923C]/45 text-white font-semibold"
                            : "bg-white/[0.025] border-white/[0.07] text-[#9CA3AF] hover:text-white"
                        }`}
                      >
                        {p.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Fine Color Sliders */}
            <div className="p-4 rounded-2xl bg-white/[0.025] border border-white/[0.07] space-y-3">
              <div className="text-[12.5px] font-semibold text-[#FAFAFA]">
                Tinh chỉnh Gamma & Nhiệt độ màu (xrandr RGB)
              </div>
              {[
                {
                  label: "Nhiệt độ màu (Kelvin)",
                  val: cfg.color.kelvin,
                  fmt: `${cfg.color.kelvin}K`,
                  min: 2700,
                  max: 8000,
                  step: 100,
                  set: (v: number) => ({ ...cfg.color, presetId: "custom", kelvin: v }),
                },
                {
                  label: "Gamma",
                  val: cfg.color.gamma,
                  fmt: cfg.color.gamma.toFixed(2),
                  min: 0.7,
                  max: 1.4,
                  step: 0.02,
                  set: (v: number) => ({ ...cfg.color, presetId: "custom", gamma: v }),
                },
                {
                  label: "Độ tương phản",
                  val: cfg.color.contrast,
                  fmt: cfg.color.contrast.toFixed(2),
                  min: 0.8,
                  max: 1.25,
                  step: 0.02,
                  set: (v: number) => ({ ...cfg.color, presetId: "custom", contrast: v }),
                },
                {
                  label: "Trần trắng (White Ceiling)",
                  val: cfg.color.whiteCeiling,
                  fmt: `${Math.round(cfg.color.whiteCeiling * 100)}%`,
                  min: 0.65,
                  max: 1.0,
                  step: 0.01,
                  set: (v: number) => ({ ...cfg.color, presetId: "custom", whiteCeiling: v }),
                },
                {
                  label: "Kênh Đỏ (R)",
                  val: cfg.color.redGain,
                  fmt: cfg.color.redGain.toFixed(2),
                  min: 0.7,
                  max: 1.2,
                  step: 0.01,
                  set: (v: number) => ({ ...cfg.color, presetId: "custom", redGain: v }),
                },
                {
                  label: "Kênh Lục (G)",
                  val: cfg.color.greenGain,
                  fmt: cfg.color.greenGain.toFixed(2),
                  min: 0.7,
                  max: 1.2,
                  step: 0.01,
                  set: (v: number) => ({ ...cfg.color, presetId: "custom", greenGain: v }),
                },
                {
                  label: "Kênh Lam (B)",
                  val: cfg.color.blueGain,
                  fmt: cfg.color.blueGain.toFixed(2),
                  min: 0.7,
                  max: 1.2,
                  step: 0.01,
                  set: (v: number) => ({ ...cfg.color, presetId: "custom", blueGain: v }),
                },
              ].map((s) => (
                <div key={s.label} className="space-y-1">
                  <div className="flex justify-between text-[11.5px] text-[#9CA3AF]">
                    <span>{s.label}</span>
                    <span className="font-mono text-white">{s.fmt}</span>
                  </div>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    value={s.val}
                    onChange={(e) => updateColorDebounced(s.set(Number(e.target.value)))}
                    className="w-full accent-[#FB923C]"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: PIPEWIRE / PULSEAUDIO STUDIO + EASYEFFECTS EQ */}
        {tab === "audio" && cfg && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="p-4 rounded-2xl bg-white/[0.025] border border-white/[0.07] space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-[#FAFAFA]">
                  Âm thanh tổng & Micro (PipeWire / PulseAudio)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="perf-open-pavu"
                    onClick={() => api.audioOpenMixer().catch(() => {})}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-[#D1D5DB]"
                  >
                    Pavucontrol
                  </button>
                  <button
                    type="button"
                    data-testid="perf-open-easyeffects"
                    onClick={() => api.audioOpenEq().catch(() => {})}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-[#FB923C]"
                  >
                    EasyEffects
                  </button>
                </div>
              </div>

              {/* Master */}
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  data-testid="perf-master-mute"
                  onClick={() =>
                    api.setMasterMute(!(audioSnap?.masterMuted ?? false)).catch(() => {})
                  }
                  className={`w-8 h-8 rounded-xl border flex items-center justify-center ${
                    audioSnap?.masterMuted
                      ? "bg-[#F87171]/18 border-[#F87171]/40 text-[#F87171]"
                      : "bg-white/[0.05] border-white/[0.08] text-[#FB923C]"
                  }`}
                >
                  {audioSnap?.masterMuted ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={audioSnap?.masterVolume ?? 65}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (audioSnap) setAudioSnap({ ...audioSnap, masterVolume: v });
                    api.setMasterVolume(v).catch(() => {});
                  }}
                  className="flex-1 accent-[#FB923C]"
                />
                <span className="font-mono text-[12px] text-white w-10 text-right">
                  {audioSnap?.masterVolume ?? 65}%
                </span>
              </div>

              {/* Mic */}
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  data-testid="perf-mic-mute"
                  onClick={() =>
                    api.audioSetMic(undefined, !(audioSnap?.micMuted ?? false)).catch(() => {})
                  }
                  className={`w-8 h-8 rounded-xl border flex items-center justify-center ${
                    audioSnap?.micMuted
                      ? "bg-[#F87171]/18 border-[#F87171]/40 text-[#F87171]"
                      : "bg-white/[0.05] border-white/[0.08] text-[#34D399]"
                  }`}
                >
                  {audioSnap?.micMuted ? (
                    <MicOff className="w-4 h-4" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={audioSnap?.micVolume ?? 80}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (audioSnap) setAudioSnap({ ...audioSnap, micVolume: v });
                    api.audioSetMic(v, undefined).catch(() => {});
                  }}
                  className="flex-1 accent-[#34D399]"
                />
                <span className="font-mono text-[12px] text-white w-10 text-right">
                  {audioSnap?.micVolume ?? 80}%
                </span>
              </div>

              {/* Per-App Mixer */}
              <div className="pt-2 border-t border-white/[0.07] space-y-2">
                <div className="text-[11.5px] font-medium text-[#9CA3AF]">
                  Âm lượng từng ứng dụng ({audioSnap?.sessions.length ?? 0})
                </div>
                {(audioSnap?.sessions ?? []).length === 0 ? (
                  <div className="text-[11.5px] text-[#6B7280] py-2">
                    Chưa có ứng dụng nào đang phát âm thanh
                  </div>
                ) : (
                  (audioSnap?.sessions ?? []).map((s) => (
                    <div
                      key={s.sinkInputId}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.025] border border-white/[0.06]"
                    >
                      <button
                        type="button"
                        onClick={() => api.audioSetAppSession(s.pid, undefined, !s.muted)}
                        className="text-[#9CA3AF] hover:text-white"
                      >
                        {s.muted ? (
                          <VolumeX className="w-3.5 h-3.5 text-[#F87171]" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5 text-[#FB923C]" />
                        )}
                      </button>
                      <span className="text-[11.5px] text-[#E5E7EB] w-28 truncate">{s.name}</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={s.volumePercent}
                        onChange={(e) =>
                          api.audioSetAppSession(s.pid, Number(e.target.value), undefined)
                        }
                        className="flex-1 accent-[#FB923C]"
                      />
                      <span className="font-mono text-[11px] text-[#9CA3AF] w-8 text-right">
                        {s.volumePercent}%
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* 10-Band Equalizer */}
            <div className="p-4 rounded-2xl bg-white/[0.025] border border-white/[0.07] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-[#FAFAFA] flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-[#FB923C]" />
                  Equalizer 10 băng tần (EasyEffects)
                </span>
                <span className="font-mono text-[10px] text-[#34D399]">
                  {audioSnap?.eqApoInstalled ? "EasyEffects sẵn sàng" : "Lưu JSON preset"}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {EQ_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    data-testid={`perf-eq-${p.id}`}
                    onClick={() => {
                      setCfg({ ...cfg, eqPreset: p.id, eqBandsDb: p.bands });
                      api
                        .audioApplyEq(p.id, p.bands)
                        .then(() => flash(`EQ: ${p.name}`))
                        .catch(() => {});
                    }}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] ${
                      cfg.eqPreset === p.id
                        ? "bg-[#FB923C]/18 border-[#FB923C]/45 text-[#FDBA74] font-semibold"
                        : "bg-white/[0.03] border-white/[0.07] text-[#9CA3AF] hover:text-white"
                    }`}
                  >
                    {p.name}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-2 pt-1">
                {EQ_FREQS.map((freq, idx) => {
                  const val = cfg.eqBandsDb[idx] ?? 0;
                  return (
                    <div key={freq} className="flex items-center gap-2">
                      <span className="font-mono text-[10.5px] text-[#9CA3AF] w-8">{freq}</span>
                      <input
                        type="range"
                        min={-8}
                        max={8}
                        step={0.5}
                        value={val}
                        onChange={(e) => {
                          const nextBands = [...cfg.eqBandsDb];
                          nextBands[idx] = Number(e.target.value);
                          setCfg({ ...cfg, eqPreset: "custom", eqBandsDb: nextBands });
                          api.audioApplyEq("custom", nextBands).catch(() => {});
                        }}
                        className="flex-1 accent-[#FB923C]"
                      />
                      <span className="font-mono text-[10px] text-white w-9 text-right">
                        {val > 0 ? `+${val}` : val}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: UNIVERSAL KEYBOARD BACKLIGHT */}
        {tab === "keyboard" && cfg && (
          <div className="p-4 rounded-2xl bg-white/[0.025] border border-white/[0.07] space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-[12.5px] font-semibold text-[#FAFAFA]">
                Đèn nền bàn phím (/sys/class/leds/*kbd_backlight*)
              </div>
              <span className="font-mono text-[10.5px] text-[#34D399]">
                {tel?.hasKbdBacklight ? "Đã phát hiện đèn phím" : "Tự động theo máy"}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {[
                { v: 0, label: "Tắt" },
                { v: 1, label: "Nhẹ (33%)" },
                { v: 2, label: "Vừa (66%)" },
                { v: 3, label: "Tối đa (100%)" },
              ].map((b) => (
                <button
                  key={b.v}
                  type="button"
                  data-testid={`perf-kbd-level-${b.v}`}
                  onClick={() => {
                    const nextKb = { ...cfg.keyboard, brightness: b.v };
                    api
                      .perfApplyKeyboard(nextKb)
                      .then((c) => {
                        setCfg(c);
                        flash(`Đèn phím: ${b.label}`);
                      })
                      .catch(() => {});
                  }}
                  className={`py-2.5 px-3 rounded-xl border text-[12px] font-medium ${
                    cfg.keyboard.brightness === b.v
                      ? "bg-[#FB923C]/18 border-[#FB923C]/45 text-[#FDBA74]"
                      : "bg-white/[0.03] border-white/[0.07] text-[#9CA3AF] hover:text-white"
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {KBD_EFFECTS.map((ef) => (
                <button
                  key={ef.id}
                  type="button"
                  data-testid={`perf-kbd-fx-${ef.id}`}
                  onClick={() => {
                    const nextKb = { ...cfg.keyboard, effect: ef.id };
                    api.perfApplyKeyboard(nextKb).then(setCfg).catch(() => {});
                  }}
                  className={`py-2 px-3 rounded-xl border text-[12px] ${
                    cfg.keyboard.effect === ef.id
                      ? "bg-[#FB923C]/16 border-[#FB923C]/45 text-white font-semibold"
                      : "bg-white/[0.025] border-white/[0.07] text-[#9CA3AF] hover:text-white"
                  }`}
                >
                  {ef.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* TAB 5: AUTOMATION & TABS */}
        {tab === "auto" && cfg && activeScenario && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* Scenario Tabs */}
            <div className="p-4 rounded-2xl bg-white/[0.025] border border-white/[0.07] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-[#FAFAFA]">
                  Tab tự mở ({activeScenario.name})
                </span>
                <button
                  type="button"
                  data-testid="perf-auto-tabs-toggle"
                  onClick={() => {
                    api
                      .perfSaveAutomation(
                        activeScenario.id,
                        !activeScenario.autoOpenTabs,
                        activeScenario.tabs,
                        cfg.autoSwitchGames,
                        cfg.restoreAfterGame,
                        cfg.gameProcesses
                      )
                      .then(setCfg)
                      .catch(() => {});
                  }}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] ${
                    activeScenario.autoOpenTabs
                      ? "bg-[#FB923C]/18 border-[#FB923C]/45 text-[#FDBA74]"
                      : "bg-white/[0.04] border-white/[0.08] text-[#9CA3AF]"
                  }`}
                >
                  {activeScenario.autoOpenTabs ? "Tự mở: Bật" : "Tự mở: Tắt"}
                </button>
              </div>

              <div className="space-y-1.5">
                {activeScenario.tabs.map((t, i) => (
                  <div
                    key={`${t.url}-${i}`}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.025] border border-white/[0.06]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const nextTabs = activeScenario.tabs.map((x, idx) =>
                          idx === i ? { ...x, enabled: !x.enabled } : x
                        );
                        api
                          .perfSaveAutomation(
                            activeScenario.id,
                            activeScenario.autoOpenTabs,
                            nextTabs,
                            cfg.autoSwitchGames,
                            cfg.restoreAfterGame,
                            cfg.gameProcesses
                          )
                          .then(setCfg)
                          .catch(() => {});
                      }}
                      className={`text-[12px] truncate text-left flex-1 ${
                        t.enabled ? "text-white" : "text-[#6B7280] line-through"
                      }`}
                    >
                      {t.title} <span className="text-[10.5px] text-[#6B7280]">({t.url})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const nextTabs = activeScenario.tabs.filter((_, idx) => idx !== i);
                        api
                          .perfSaveAutomation(
                            activeScenario.id,
                            activeScenario.autoOpenTabs,
                            nextTabs,
                            cfg.autoSwitchGames,
                            cfg.restoreAfterGame,
                            cfg.gameProcesses
                          )
                          .then(setCfg)
                          .catch(() => {});
                      }}
                      className="text-[#9CA3AF] hover:text-[#F87171]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  value={newTabTitle}
                  onChange={(e) => setNewTabTitle(e.target.value)}
                  placeholder="Tên tab"
                  className="w-28 h-8 px-2.5 rounded-xl bg-black/40 border border-white/[0.1] text-[11.5px] text-white outline-none"
                />
                <input
                  value={newTabUrl}
                  onChange={(e) => setNewTabUrl(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 h-8 px-2.5 rounded-xl bg-black/40 border border-white/[0.1] text-[11.5px] text-white outline-none"
                />
                <button
                  type="button"
                  data-testid="perf-add-tab-btn"
                  onClick={() => {
                    if (!newTabUrl.trim()) return;
                    const nextTabs = [
                      ...activeScenario.tabs,
                      {
                        title: newTabTitle.trim() || newTabUrl.trim(),
                        url: newTabUrl.trim(),
                        enabled: true,
                      },
                    ];
                    api
                      .perfSaveAutomation(
                        activeScenario.id,
                        activeScenario.autoOpenTabs,
                        nextTabs,
                        cfg.autoSwitchGames,
                        cfg.restoreAfterGame,
                        cfg.gameProcesses
                      )
                      .then((c) => {
                        setCfg(c);
                        setNewTabTitle("");
                        setNewTabUrl("");
                      })
                      .catch(() => {});
                  }}
                  className="h-8 px-3 rounded-xl bg-[#FB923C] text-[#050507] text-[11.5px] font-bold"
                >
                  Thêm
                </button>
              </div>
            </div>

            {/* Game Auto-Switch */}
            <div className="p-4 rounded-2xl bg-white/[0.025] border border-white/[0.07] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-[#FAFAFA]">
                  Tự chuyển chế độ khi mở Game / App nặng
                </span>
                <button
                  type="button"
                  data-testid="perf-auto-game-toggle"
                  onClick={() => {
                    api
                      .perfSaveAutomation(
                        activeScenario.id,
                        activeScenario.autoOpenTabs,
                        activeScenario.tabs,
                        !cfg.autoSwitchGames,
                        cfg.restoreAfterGame,
                        cfg.gameProcesses
                      )
                      .then(setCfg)
                      .catch(() => {});
                  }}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] ${
                    cfg.autoSwitchGames
                      ? "bg-[#34D399]/18 border-[#34D399]/45 text-[#6EE7B7]"
                      : "bg-white/[0.04] border-white/[0.08] text-[#9CA3AF]"
                  }`}
                >
                  {cfg.autoSwitchGames ? "Đang bật" : "Đang tắt"}
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {cfg.gameProcesses.map((proc) => (
                  <span
                    key={proc}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/[0.08] font-mono text-[11px] text-[#E5E7EB]"
                  >
                    {proc}
                    <button
                      type="button"
                      onClick={() => {
                        const nextList = cfg.gameProcesses.filter((x) => x !== proc);
                        api
                          .perfSaveAutomation(
                            activeScenario.id,
                            activeScenario.autoOpenTabs,
                            activeScenario.tabs,
                            cfg.autoSwitchGames,
                            cfg.restoreAfterGame,
                            nextList
                          )
                          .then(setCfg)
                          .catch(() => {});
                      }}
                      className="text-[#9CA3AF] hover:text-[#F87171]"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  value={newGameProc}
                  onChange={(e) => setNewGameProc(e.target.value)}
                  placeholder="Tên tiến trình Linux (vd: cs2, blender, obs)..."
                  className="flex-1 h-8 px-2.5 rounded-xl bg-black/40 border border-white/[0.1] text-[11.5px] text-white outline-none"
                />
                <button
                  type="button"
                  data-testid="perf-add-game-btn"
                  onClick={() => {
                    const p = newGameProc.trim().toLowerCase();
                    if (!p) return;
                    const nextList = Array.from(new Set([...cfg.gameProcesses, p]));
                    api
                      .perfSaveAutomation(
                        activeScenario.id,
                        activeScenario.autoOpenTabs,
                        activeScenario.tabs,
                        cfg.autoSwitchGames,
                        cfg.restoreAfterGame,
                        nextList
                      )
                      .then((c) => {
                        setCfg(c);
                        setNewGameProc("");
                      })
                      .catch(() => {});
                  }}
                  className="h-8 px-3 rounded-xl bg-[#FB923C] text-[#050507] text-[11.5px] font-bold"
                >
                  Thêm
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
