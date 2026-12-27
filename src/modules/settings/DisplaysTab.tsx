import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ExternalLink,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  Star,
  Sun,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import type {
  DisplayLayoutApply,
  DisplayOutputApply,
  DisplayOutputInfo,
  DisplayOverview,
} from "../../lib/types";

const PREVIEW_DISPLAY_OVERVIEW: DisplayOverview = {
  outputs: [
    {
      name: "eDP-1",
      connected: true,
      enabled: true,
      primary: true,
      currentMode: "1920x1080",
      currentHz: 144,
      x: 0,
      y: 360,
      width: 1920,
      height: 1080,
      rotation: "normal",
      scale: 1,
      physicalMm: [344, 194],
      modes: [
        { resolution: "1920x1080", width: 1920, height: 1080, refreshRates: [144, 120, 60], currentHz: 144, preferred: true },
        { resolution: "1600x900", width: 1600, height: 900, refreshRates: [60], currentHz: null, preferred: false },
      ],
    },
    {
      name: "HDMI-1",
      connected: true,
      enabled: true,
      primary: false,
      currentMode: "2560x1440",
      currentHz: 144,
      x: 1920,
      y: 0,
      width: 2560,
      height: 1440,
      rotation: "normal",
      scale: 1,
      physicalMm: [597, 336],
      modes: [
        { resolution: "2560x1440", width: 2560, height: 1440, refreshRates: [144, 120, 60], currentHz: 144, preferred: true },
        { resolution: "1920x1080", width: 1920, height: 1080, refreshRates: [120, 60], currentHz: null, preferred: false },
      ],
    },
  ],
  layoutMode: "extend",
  brightnessPercent: 82,
  nightLightEnabled: false,
  nightLightKelvin: 4500,
  hasPendingRevert: false,
  savedLayoutExists: false,
};

function toApplyList(outputs: DisplayOutputInfo[]): DisplayOutputApply[] {
  return outputs.map((o) => ({
    name: o.name,
    enabled: o.enabled,
    primary: o.primary,
    mode: o.currentMode || o.modes[0]?.resolution || "1920x1080",
    hz: o.currentHz || o.modes[0]?.refreshRates[0] || 60,
    x: o.x,
    y: o.y,
    rotation: o.rotation || "normal",
    scale: o.scale || 1,
  }));
}

export function DisplaysTab({ onNotify }: { onNotify: (msg: string, isError?: boolean) => void }) {
  const [overview, setOverview] = useState<DisplayOverview>(PREVIEW_DISPLAY_OVERVIEW);
  const [drafts, setDrafts] = useState<DisplayOutputApply[]>(() =>
    toApplyList(PREVIEW_DISPLAY_OVERVIEW.outputs)
  );
  const [layoutMode, setLayoutMode] = useState<string>("extend");
  const [selectedName, setSelectedName] = useState<string>("eDP-1");
  const [brightness, setBrightness] = useState<number>(82);
  const [nightEnabled, setNightEnabled] = useState<boolean>(false);
  const [nightKelvin, setNightKelvin] = useState<number>(4500);
  const [loading, setLoading] = useState(false);
  const [revertCountdown, setRevertCountdown] = useState<number | null>(null);

  const loadDisplays = useCallback(() => {
    setLoading(true);
    api
      .displaysOverview()
      .then((res) => {
        if (res.outputs.length > 0) {
          setOverview(res);
          setDrafts(toApplyList(res.outputs));
          setLayoutMode(res.layoutMode);
          setSelectedName((cur) =>
            res.outputs.some((o) => o.name === cur) ? cur : res.outputs[0].name
          );
          if (res.brightnessPercent !== null) setBrightness(res.brightnessPercent);
          setNightEnabled(res.nightLightEnabled);
          setNightKelvin(res.nightLightKelvin);
        }
      })
      .catch(() => {
        // browser preview fallback stays active
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadDisplays();
  }, [loadDisplays]);

  const handleRevert = useCallback(async () => {
    setRevertCountdown(null);
    try {
      const res = await api.displaysRevert();
      if (res.outputs.length > 0) {
        setOverview(res);
        setDrafts(toApplyList(res.outputs));
        setLayoutMode(res.layoutMode);
      }
      onNotify("Đã hoàn tác về cấu hình màn hình an toàn trước đó");
    } catch {
      onNotify("Đã hoàn tác cấu hình màn hình");
    }
  }, [onNotify]);

  // 15-second auto-revert safety timer
  useEffect(() => {
    if (revertCountdown === null) return;
    if (revertCountdown <= 0) {
      handleRevert();
      return;
    }
    const id = window.setTimeout(() => {
      setRevertCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [revertCountdown, handleRevert]);

  const selectedInfo =
    overview.outputs.find((o) => o.name === selectedName) ?? overview.outputs[0];
  const selectedDraft =
    drafts.find((d) => d.name === selectedName) ?? drafts[0];

  const updateDraft = (name: string, patch: Partial<DisplayOutputApply>) => {
    setDrafts((prev) => prev.map((d) => (d.name === name ? { ...d, ...patch } : d)));
  };

  const setPrimary = (name: string) => {
    setDrafts((prev) =>
      prev.map((d) => ({ ...d, primary: d.name === name, enabled: d.name === name ? true : d.enabled }))
    );
  };

  const snapRelative = (dir: "left" | "right" | "above" | "below") => {
    if (!selectedDraft || drafts.length < 2) return;
    const anchor =
      drafts.find((d) => d.name !== selectedDraft.name && d.primary) ??
      drafts.find((d) => d.name !== selectedDraft.name);
    if (!anchor) return;
    const [aw, ah] = anchor.mode.split("x").map((n) => parseInt(n, 10) || 1920);
    const [sw, sh] = selectedDraft.mode.split("x").map((n) => parseInt(n, 10) || 1920);

    let nx = anchor.x;
    let ny = anchor.y;
    if (dir === "right") {
      nx = anchor.x + aw;
      ny = anchor.y;
    } else if (dir === "left") {
      nx = anchor.x - sw;
      ny = anchor.y;
    } else if (dir === "above") {
      nx = anchor.x;
      ny = anchor.y - sh;
    } else {
      nx = anchor.x;
      ny = anchor.y + ah;
    }

    // Normalize coordinates so min x and min y are 0
    const updated = drafts.map((d) =>
      d.name === selectedDraft.name ? { ...d, x: nx, y: ny, enabled: true } : d
    );
    const minX = Math.min(...updated.map((d) => d.x));
    const minY = Math.min(...updated.map((d) => d.y));
    setDrafts(updated.map((d) => ({ ...d, x: d.x - minX, y: d.y - minY })));
    setLayoutMode("extend");
  };

  const handleModeSwitch = (mode: "single" | "extend" | "mirror") => {
    setLayoutMode(mode);
    if (mode === "single") {
      setDrafts((prev) =>
        prev.map((d) => ({ ...d, enabled: d.name === selectedName, primary: d.name === selectedName }))
      );
    } else if (mode === "mirror") {
      setDrafts((prev) => prev.map((d) => ({ ...d, enabled: true, x: 0, y: 0 })));
    } else {
      let curX = 0;
      setDrafts((prev) =>
        prev.map((d) => {
          const w = parseInt(d.mode.split("x")[0], 10) || 1920;
          const next = { ...d, enabled: true, x: curX, y: 0 };
          curX += w;
          return next;
        })
      );
    }
  };

  const handleApplyLayout = async () => {
    const payload: DisplayLayoutApply = {
      layoutMode,
      outputs: drafts,
      nightLightEnabled: nightEnabled,
      nightLightKelvin: nightKelvin,
    };
    try {
      const res = await api.displaysApply(payload, false);
      if (res.outputs.length > 0) setOverview(res);
    } catch {
      // Allow testing the 15s confirmation safety flow cleanly in browser preview too
    }
    setRevertCountdown(15);
  };

  const handleConfirmLayout = async () => {
    setRevertCountdown(null);
    const payload: DisplayLayoutApply = {
      layoutMode,
      outputs: drafts,
      nightLightEnabled: nightEnabled,
      nightLightKelvin: nightKelvin,
    };
    try {
      await api.displaysConfirm(payload);
      onNotify("Đã lưu bố cục đa màn hình vào ~/.config/aether-debian/display_layout.json");
    } catch {
      onNotify("Đã xác nhận giữ cấu hình màn hình mới");
    }
  };

  const handleNightLightChange = async (nextOn: boolean, nextK: number) => {
    setNightEnabled(nextOn);
    setNightKelvin(nextK);
    await api.displaysSetNightLight(nextOn, nextK).catch(() => {});
  };

  const handleBrightnessChange = (val: number) => {
    setBrightness(val);
    api.displaysSetBrightness(val).catch(() => {});
  };

  // Compute canvas bounding box for proportional multi-monitor visualization
  const canvasScale = 0.085;
  const maxX = Math.max(
    1920,
    ...drafts.map((d) => d.x + (parseInt(d.mode.split("x")[0], 10) || 1920))
  );
  const maxY = Math.max(
    1080,
    ...drafts.map((d) => d.y + (parseInt(d.mode.split("x")[1], 10) || 1080))
  );
  const boxW = Math.max(320, maxX * canvasScale);
  const boxH = Math.max(120, maxY * canvasScale);

  const selectedModes = selectedInfo?.modes ?? [];
  const activeModeObj =
    selectedModes.find((m) => m.resolution === selectedDraft?.mode) ?? selectedModes[0];
  const hzChoices = activeModeObj?.refreshRates?.length ? activeModeObj.refreshRates : [60, 120, 144];

  return (
    <div className="space-y-5 relative">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[19px] font-bold text-[#FAFAFA] tracking-tight">
            Màn hình & Đa màn hình
          </h2>
          <p className="text-[12.5px] text-[#9CA3AF] mt-0.5">
            XRandR đa màn hình · Tự động khôi phục khi đăng nhập · Bảo vệ hoàn tác sau 15 giây
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="display-refresh-btn"
            onClick={loadDisplays}
            className="h-9 px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-[12px] text-[#E4E4E7] flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[#FB923C]" : ""}`} />
            Quét màn hình
          </button>
          <button
            type="button"
            data-testid="display-fallback-arandr"
            onClick={() =>
              api
                .sysOpenFallbackTool("displays")
                .then((m) => onNotify(m))
                .catch((e) => onNotify(String(e), true))
            }
            className="h-9 px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-[12px] text-[#D4D4D8] flex items-center gap-1.5"
          >
            ARandR <ExternalLink className="w-3.5 h-3.5 text-[#FB923C]" />
          </button>
          <button
            type="button"
            data-testid="display-apply-btn"
            onClick={handleApplyLayout}
            className="h-9 px-4 rounded-xl bg-[#FB923C] hover:bg-[#FDBA74] text-[#050507] font-bold text-[12px] flex items-center gap-1.5 transition-colors"
          >
            <Check className="w-4 h-4" /> Áp dụng bố cục
          </button>
        </div>
      </div>

      {/* Layout Mode Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.08]">
        <div className="flex items-center gap-2">
          {(
            [
              { id: "extend", label: "Mở rộng (Extend)" },
              { id: "mirror", label: "Nhân bản (Mirror)" },
              { id: "single", label: "Chỉ màn đang chọn" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              data-testid={`display-mode-${m.id}`}
              onClick={() => handleModeSwitch(m.id)}
              className={`px-3.5 py-1.5 rounded-xl text-[12px] font-medium border transition-colors ${
                layoutMode === m.id
                  ? "bg-[#FB923C]/18 border-[#FB923C]/50 text-[#FDBA74] font-semibold"
                  : "bg-white/[0.03] border-white/[0.08] text-[#A1A1AA] hover:text-white"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {drafts.length >= 2 && selectedDraft && (
          <div className="flex items-center gap-1.5 text-[11.5px] text-[#9CA3AF]">
            <span>Đặt {selectedDraft.name}:</span>
            {(
              [
                { dir: "left", icon: ArrowLeft, title: "Bên trái" },
                { dir: "right", icon: ArrowRight, title: "Bên phải" },
                { dir: "above", icon: ArrowUp, title: "Phía trên" },
                { dir: "below", icon: ArrowDown, title: "Phía dưới" },
              ] as const
            ).map((btn) => {
              const Icon = btn.icon;
              return (
                <button
                  key={btn.dir}
                  type="button"
                  data-testid={`display-snap-${btn.dir}`}
                  title={btn.title}
                  onClick={() => snapRelative(btn.dir)}
                  className="h-7 px-2 rounded-lg bg-white/[0.05] hover:bg-[#FB923C]/20 border border-white/[0.09] text-[#E4E4E7] flex items-center gap-1"
                >
                  <Icon className="w-3.5 h-3.5 text-[#FB923C]" />
                  <span>{btn.title}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Interactive Multi-Monitor Visual Canvas */}
      <div
        data-testid="display-canvas"
        className="rounded-2xl bg-[#07070A] border border-white/[0.09] p-5 flex items-center justify-center overflow-x-auto min-h-[195px]"
        style={{
          backgroundImage:
            "radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)",
          backgroundSize: "20px 20px",
        }}
      >
        <div className="relative" style={{ width: boxW + 24, height: boxH + 24 }}>
          {drafts.map((d, idx) => {
            const [w, h] = d.mode.split("x").map((n) => parseInt(n, 10) || 1920);
            const active = d.name === selectedName;
            const left = layoutMode === "mirror" ? 12 + idx * 14 : 12 + d.x * canvasScale;
            const top = layoutMode === "mirror" ? 12 + idx * 14 : 12 + d.y * canvasScale;
            const width = Math.max(125, w * canvasScale);
            const height = Math.max(82, h * canvasScale);
            return (
              <button
                key={d.name}
                type="button"
                data-testid={`display-box-${d.name}`}
                onClick={() => setSelectedName(d.name)}
                style={{ left, top, width, height }}
                className={`absolute rounded-2xl border p-3 flex flex-col justify-between text-left transition-all ${
                  !d.enabled
                    ? "bg-white/[0.02] border-dashed border-white/15 opacity-55"
                    : active
                    ? "bg-[#FB923C]/[0.16] border-[#FB923C] shadow-[0_0_24px_rgba(251,146,60,0.25)] z-10"
                    : "bg-[#121218]/90 border-white/[0.16] hover:border-white/35"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[12px] font-bold text-white flex items-center gap-1 truncate">
                    <Monitor className="w-3.5 h-3.5 text-[#FB923C] shrink-0" />
                    {d.name}
                  </span>
                  {d.primary && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#FB923C]/25 text-[#FDBA74] text-[9.5px] font-bold shrink-0">
                      ★ CHÍNH
                    </span>
                  )}
                </div>
                <div className="font-mono text-[10.5px] text-[#D4D4D8] tabular">
                  {d.enabled ? `${d.mode} · ${Math.round(d.hz ?? 60)}Hz` : "Đang tắt"}
                </div>
                <div className="font-mono text-[9.5px] text-[#71717A] tabular">
                  ({d.x}, {d.y}) · {Math.round(d.scale * 100)}%
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Monitor Inspector + Brightness & Night Light */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {selectedDraft && (
          <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="text-[14px] font-semibold text-white">
                Cấu hình cổng <span className="text-[#FB923C] font-mono">{selectedDraft.name}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="display-set-primary-btn"
                  onClick={() => setPrimary(selectedDraft.name)}
                  disabled={selectedDraft.primary}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border flex items-center gap-1 ${
                    selectedDraft.primary
                      ? "bg-[#34D399]/15 border-[#34D399]/40 text-[#6EE7B7]"
                      : "bg-white/[0.05] border-white/[0.1] text-[#D4D4D8] hover:text-white"
                  }`}
                >
                  <Star className="w-3 h-3" />
                  {selectedDraft.primary ? "Đang là màn chính" : "Đặt làm màn chính"}
                </button>
                {drafts.length > 1 && (
                  <button
                    type="button"
                    data-testid="display-toggle-output-btn"
                    onClick={() =>
                      updateDraft(selectedDraft.name, { enabled: !selectedDraft.enabled })
                    }
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                      selectedDraft.enabled
                        ? "bg-white/[0.06] border-white/[0.12] text-white"
                        : "bg-[#F87171]/15 border-[#F87171]/40 text-[#FCA5A5]"
                    }`}
                  >
                    {selectedDraft.enabled ? "Đang bật" : "Đã tắt"}
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-[#9CA3AF] block mb-1">Độ phân giải</label>
                <select
                  data-testid="display-res-select"
                  value={selectedDraft.mode}
                  onChange={(e) => updateDraft(selectedDraft.name, { mode: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl bg-[#09090D] border border-white/[0.12] text-[12.5px] text-white font-mono outline-none"
                >
                  {(selectedModes.length > 0
                    ? selectedModes.map((m) => m.resolution)
                    : [selectedDraft.mode, "1920x1080", "2560x1440"]
                  ).map((res) => (
                    <option key={res} value={res}>
                      {res}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-[#9CA3AF] block mb-1">Tần số quét (Hz)</label>
                <div className="flex flex-wrap gap-1.5">
                  {hzChoices.slice(0, 4).map((hz) => {
                    const isCur = Math.abs((selectedDraft.hz ?? 60) - hz) < 0.6;
                    return (
                      <button
                        key={hz}
                        type="button"
                        onClick={() => updateDraft(selectedDraft.name, { hz })}
                        className={`h-9 px-2.5 rounded-xl font-mono text-[11.5px] border ${
                          isCur
                            ? "bg-[#FB923C]/18 border-[#FB923C]/50 text-[#FDBA74] font-bold"
                            : "bg-white/[0.04] border-white/[0.09] text-[#A1A1AA]"
                        }`}
                      >
                        {Math.round(hz)}Hz
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-[#9CA3AF] block mb-1">Xoay màn hình</label>
                <div className="flex gap-1.5">
                  {(
                    [
                      { v: "normal", l: "0°" },
                      { v: "left", l: "90°" },
                      { v: "inverted", l: "180°" },
                      { v: "right", l: "270°" },
                    ] as const
                  ).map((rot) => (
                    <button
                      key={rot.v}
                      type="button"
                      data-testid={`display-rot-${rot.v}`}
                      onClick={() => updateDraft(selectedDraft.name, { rotation: rot.v })}
                      className={`flex-1 h-8 rounded-lg text-[11.5px] font-mono border ${
                        selectedDraft.rotation === rot.v
                          ? "bg-[#FB923C]/18 border-[#FB923C]/50 text-[#FDBA74] font-bold"
                          : "bg-white/[0.04] border-white/[0.09] text-[#A1A1AA]"
                      }`}
                    >
                      {rot.l}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-[11px] text-[#9CA3AF] block mb-1">Tỉ lệ hiển thị (Scale)</label>
                <div className="flex gap-1.5">
                  {[1, 1.25, 1.5, 1.75].map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => updateDraft(selectedDraft.name, { scale: sc })}
                      className={`flex-1 h-8 rounded-lg text-[11px] font-mono border ${
                        Math.abs(selectedDraft.scale - sc) < 0.05
                          ? "bg-[#FB923C]/18 border-[#FB923C]/50 text-[#FDBA74] font-bold"
                          : "bg-white/[0.04] border-white/[0.09] text-[#A1A1AA]"
                      }`}
                    >
                      {Math.round(sc * 100)}%
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Brightness & Night Light Card */}
        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[13px]">
              <span className="font-semibold text-white flex items-center gap-2">
                <Sun className="w-4 h-4 text-[#FB923C]" /> Độ sáng màn hình
              </span>
              <span className="font-mono text-[#FB923C] tabular">{brightness}%</span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              data-testid="display-brightness-slider"
              value={brightness}
              onChange={(e) => handleBrightnessChange(Number(e.target.value))}
              className="w-full accent-[#FB923C]"
            />
          </div>

          <div className="pt-3 border-t border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[13px] font-semibold text-white flex items-center gap-2">
                  <Moon className="w-4 h-4 text-[#FB923C]" /> Ánh sáng đêm (Night Light)
                </div>
                <div className="text-[11.5px] text-[#9CA3AF]">
                  Lọc ánh sáng xanh qua XRandR Gamma — bảo vệ mắt ban đêm
                </div>
              </div>
              <button
                type="button"
                data-testid="display-nightlight-toggle"
                onClick={() => handleNightLightChange(!nightEnabled, nightKelvin)}
                className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                  nightEnabled ? "bg-[#FB923C] justify-end" : "bg-white/[0.15] justify-start"
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-[#050507]" />
              </button>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-[11px] text-[#9CA3AF] w-16">Nhiệt màu</span>
              <input
                type="range"
                min={2700}
                max={6500}
                step={100}
                value={nightKelvin}
                onChange={(e) => handleNightLightChange(nightEnabled, Number(e.target.value))}
                className="flex-1 accent-[#FB923C]"
              />
              <span className="font-mono text-[11.5px] text-[#FDBA74] w-14 text-right tabular">
                {nightKelvin}K
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 15-Second Safe Auto-Revert Modal */}
      {revertCountdown !== null && (
        <div
          data-testid="display-revert-modal"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-[460px] rounded-2xl bg-[#0D0D12] border border-[#FB923C]/55 p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FB923C]/18 border border-[#FB923C]/45 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-[#FB923C]" />
              </div>
              <div>
                <h3 className="text-[15px] font-bold text-white">
                  Giữ cấu hình màn hình mới?
                </h3>
                <p className="text-[12.5px] text-[#A1A1AA] mt-1">
                  Hệ thống sẽ tự động hoàn tác về cấu hình cũ sau{" "}
                  <span className="font-mono font-bold text-[#FB923C] text-[14px]">
                    {revertCountdown}s
                  </span>{" "}
                  nếu màn hình bị đen hoặc bạn không xác nhận.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                data-testid="display-revert-btn"
                onClick={handleRevert}
                className="h-9 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-[12.5px] text-[#E4E4E7] flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Hoàn tác ngay
              </button>
              <button
                type="button"
                data-testid="display-confirm-btn"
                onClick={handleConfirmLayout}
                className="h-9 px-4 rounded-xl bg-[#FB923C] hover:bg-[#FDBA74] text-[#050507] font-bold text-[12.5px] flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" /> Giữ cấu hình này
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
