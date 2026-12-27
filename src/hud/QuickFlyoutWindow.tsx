import { listen } from "@tauri-apps/api/event";
import {
  Check,
  ExternalLink,
  Headphones,
  Loader2,
  Lock,
  RefreshCw,
  Speaker,
  Sun,
  Volume1,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import type { AudioOverview, WifiNetworkItem, WifiOverview } from "../lib/types";

function SignalBars({ percent, connected }: { percent: number; connected?: boolean }) {
  const level = percent >= 75 ? 4 : percent >= 50 ? 3 : percent >= 25 ? 2 : 1;
  const activeColor = connected
    ? "bg-[#FB923C]"
    : percent >= 60
    ? "bg-[#E4E4E7]"
    : "bg-[#FBBF24]";
  return (
    <div className="flex items-end gap-[2px] h-3.5 w-4 shrink-0" title={`${percent}%`}>
      {[1, 2, 3, 4].map((bar) => (
        <span
          key={bar}
          style={{ height: `${bar * 25}%` }}
          className={`w-[3px] rounded-full transition-colors ${
            bar <= level ? activeColor : "bg-white/[0.14]"
          }`}
        />
      ))}
    </div>
  );
}

/**
 * 1. Dedicated Standalone Wi-Fi Flyout (NetworkManager / nmcli ONLY — separate from Audio)
 */
export function WifiFlyoutWindow() {
  const [wifi, setWifi] = useState<WifiOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [connectingSsid, setConnectingSsid] = useState<string | null>(null);
  const [passwordTarget, setPasswordTarget] = useState<string | null>(null);
  const [passwordDraft, setPasswordDraft] = useState("");
  const [note, setNote] = useState<string | null>(null);

  const loadWifi = useCallback((rescan = false) => {
    setLoading(true);
    api
      .getWifiOverview(rescan)
      .then(setWifi)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadWifi(false);
    let unlisten: (() => void) | undefined;
    try {
      listen("wifi_flyout-opened", () => {
        setNote(null);
        setPasswordTarget(null);
        setPasswordDraft("");
        loadWifi(true);
      })
        .then((fn) => {
          unlisten = fn;
        })
        .catch(() => {});
    } catch {
      // browser preview
    }
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") api.hideWifiFlyout().catch(() => {});
    };
    window.addEventListener("keydown", onKey);
    return () => {
      unlisten?.();
      window.removeEventListener("keydown", onKey);
    };
  }, [loadWifi]);

  const handleSelectWifi = async (net: WifiNetworkItem) => {
    if (net.connected) {
      setConnectingSsid(net.ssid);
      setNote(null);
      await api.disconnectWifi().catch(() => {});
      setTimeout(() => {
        setConnectingSsid(null);
        loadWifi(false);
      }, 600);
      return;
    }
    if (net.saved || !net.secured) {
      setConnectingSsid(net.ssid);
      setPasswordTarget(null);
      setNote(null);
      try {
        const msg = await api.connectWifi(net.ssid, undefined, !net.secured);
        setNote(msg);
      } catch (err) {
        setNote(String(err));
      } finally {
        setTimeout(() => {
          setConnectingSsid(null);
          loadWifi(false);
        }, 1200);
      }
    } else {
      setPasswordTarget((cur) => (cur === net.ssid ? null : net.ssid));
      setPasswordDraft("");
      setNote(null);
    }
  };

  const handleConnectWithPassword = async (ssid: string) => {
    if (passwordDraft.length < 8) {
      setNote("Mật khẩu Wi-Fi cần ít nhất 8 ký tự");
      return;
    }
    setConnectingSsid(ssid);
    setNote(null);
    try {
      const msg = await api.connectWifi(ssid, passwordDraft, false);
      setNote(msg);
      setPasswordTarget(null);
      setPasswordDraft("");
    } catch (err) {
      setNote(String(err));
    } finally {
      setTimeout(() => {
        setConnectingSsid(null);
        loadWifi(false);
      }, 1500);
    }
  };

  return (
    <div className="w-full h-full rounded-[20px] bg-[#0A0A0D]/[0.97] border border-white/[0.14] border-b-[#FB923C]/45 flex flex-col overflow-hidden select-none">
      {/* Clean Single-Purpose Wi-Fi Header */}
      <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Wifi className="w-4 h-4 text-[#FB923C]" />
          <span className="text-[13px] font-semibold text-[#FAFAFA]">Mạng Wi-Fi</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="wifi-rescan-btn"
            onClick={() => loadWifi(true)}
            disabled={loading}
            title="Quét lại Wi-Fi"
            className="w-7 h-7 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.08] text-[#D4D4D8] flex items-center justify-center"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[#FB923C]" : ""}`} />
          </button>
          <button
            type="button"
            data-testid="wifi-close-btn"
            onClick={() => api.hideWifiFlyout().catch(() => {})}
            title="Đóng"
            className="w-7 h-7 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.08] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Connected Status Card */}
      <div className="px-3.5 pt-3 pb-2">
        <div className="p-3 rounded-2xl bg-[#FB923C]/[0.1] border border-[#FB923C]/30 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#FB923C]/18 border border-[#FB923C]/35 text-[#FB923C] flex items-center justify-center shrink-0">
            {wifi?.connectedSsid ? (
              <Wifi className="w-4 h-4" />
            ) : (
              <WifiOff className="w-4 h-4 text-[#A1A1AA]" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-white truncate">
              {wifi?.connectedSsid || "Chưa kết nối Wi-Fi"}
            </div>
            <div className="text-[11px] text-[#A1A1AA] truncate font-mono tabular">
              {wifi?.connectedSsid
                ? `${wifi.connectedSignal}% · ${wifi.connectedBand}${
                    wifi.linkSpeedMbps ? ` · ${wifi.linkSpeedMbps} Mbps` : ""
                  }`
                : wifi?.adapterDesc || "NetworkManager"}
            </div>
          </div>
        </div>
      </div>

      {note && (
        <div className="mx-3.5 mb-2 px-3 py-1.5 rounded-xl bg-[#FB923C]/12 border border-[#FB923C]/30 text-[11.5px] text-[#FDBA74]">
          {note}
        </div>
      )}

      <div className="px-4 pb-1.5 flex items-center justify-between text-[11px] text-[#71717A]">
        <span>Mạng khả dụng ({wifi?.networks.length ?? 0})</span>
        <span className="font-mono text-[10.5px]">{wifi?.interfaceName || "wlan0"}</span>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-2 space-y-1">
        {!wifi ? (
          <div className="py-10 flex items-center justify-center gap-2 text-[12px] text-[#A1A1AA]">
            <Loader2 className="w-4 h-4 animate-spin text-[#FB923C]" /> Đang quét...
          </div>
        ) : wifi.networks.length === 0 ? (
          <div className="py-10 text-center text-[12px] text-[#71717A]">
            Không tìm thấy mạng Wi-Fi
          </div>
        ) : (
          wifi.networks.map((net) => {
            const isBusy = connectingSsid === net.ssid;
            const askingPwd = passwordTarget === net.ssid;
            return (
              <div
                key={net.ssid}
                className={`rounded-xl border transition-colors ${
                  net.connected
                    ? "bg-[#FB923C]/[0.12] border-[#FB923C]/38"
                    : "bg-white/[0.025] border-white/[0.07] hover:bg-white/[0.06]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectWifi(net)}
                  className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <SignalBars percent={net.signal} connected={net.connected} />
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-white truncate flex items-center gap-1.5">
                        <span className="truncate">{net.ssid}</span>
                        {net.secured && <Lock className="w-3 h-3 text-[#71717A] shrink-0" />}
                      </div>
                      <div className="font-mono text-[10px] text-[#A1A1AA]">
                        {net.connected ? "Đã kết nối" : net.saved ? "Đã lưu" : net.auth} ·{" "}
                        {net.band}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-[#FB923C] shrink-0">
                    {isBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : net.connected ? (
                      "Ngắt"
                    ) : (
                      "Kết nối"
                    )}
                  </span>
                </button>

                {askingPwd && (
                  <div className="px-3 pb-2.5 flex items-center gap-1.5">
                    <input
                      type="password"
                      value={passwordDraft}
                      onChange={(e) => setPasswordDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleConnectWithPassword(net.ssid);
                      }}
                      placeholder="Mật khẩu Wi-Fi..."
                      className="flex-1 h-7 px-2.5 rounded-lg bg-black/50 border border-white/[0.12] text-[11.5px] text-white outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleConnectWithPassword(net.ssid)}
                      className="h-7 px-3 rounded-lg bg-[#FB923C] text-[#050507] text-[11px] font-bold"
                    >
                      Vào
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="px-3.5 py-2 border-t border-white/[0.08] bg-black/40 flex items-center justify-between gap-2">
        <button
          type="button"
          data-testid="wifi-bluetooth-btn"
          onClick={() => {
            api.focusMainModule("settings:bluetooth").catch(() => {});
            api.hideWifiFlyout().catch(() => {});
          }}
          className="text-[11px] text-[#A1A1AA] hover:text-white flex items-center gap-1"
        >
          Bluetooth <ExternalLink className="w-3 h-3 text-[#FB923C]" />
        </button>
        <button
          type="button"
          data-testid="wifi-settings-btn"
          onClick={() => {
            api.focusMainModule("settings:network").catch(() => {});
            api.hideWifiFlyout().catch(() => {});
          }}
          className="text-[11px] text-[#A1A1AA] hover:text-white flex items-center gap-1"
        >
          Cài đặt mạng <ExternalLink className="w-3 h-3 text-[#FB923C]" />
        </button>
      </div>
    </div>
  );
}

/**
 * 2. Dedicated Standalone Audio & Brightness Flyout (PipeWire / PulseAudio ONLY — separate from Wi-Fi)
 */
export function AudioFlyoutWindow() {
  const [audio, setAudio] = useState<AudioOverview | null>(null);
  const [volDraft, setVolDraft] = useState<number>(50);
  const [brightDraft, setBrightDraft] = useState<number | null>(null);
  const [switchingDev, setSwitchingDev] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const volTimerRef = useRef<number | null>(null);
  const brightTimerRef = useRef<number | null>(null);

  const loadAudio = useCallback(() => {
    api
      .getAudioOverview(true)
      .then((data) => {
        setAudio(data);
        setVolDraft(data.volumePercent);
        if (data.brightness !== null) setBrightDraft(data.brightness);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadAudio();
    let unlisten: (() => void) | undefined;
    try {
      listen("audio_flyout-opened", () => {
        setNote(null);
        loadAudio();
      })
        .then((fn) => {
          unlisten = fn;
        })
        .catch(() => {});
    } catch {
      // browser preview
    }
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") api.hideAudioFlyout().catch(() => {});
    };
    window.addEventListener("keydown", onKey);
    return () => {
      unlisten?.();
      window.removeEventListener("keydown", onKey);
    };
  }, [loadAudio]);

  const handleVolumeSlider = (nextVal: number) => {
    setVolDraft(nextVal);
    setAudio((prev) =>
      prev ? { ...prev, volumePercent: nextVal, muted: nextVal === 0 } : prev
    );
    if (volTimerRef.current) window.clearTimeout(volTimerRef.current);
    volTimerRef.current = window.setTimeout(() => {
      api.setMasterVolume(nextVal).catch(() => {});
    }, 24);
  };

  const handleToggleMute = async () => {
    const nextMute = !(audio?.muted ?? false);
    setAudio((prev) => (prev ? { ...prev, muted: nextMute } : prev));
    await api.setMasterMute(nextMute).catch(() => {});
  };

  const handleSwitchDevice = async (devId: string) => {
    setSwitchingDev(devId);
    setNote(null);
    try {
      await api.setDefaultAudioDevice(devId);
      setTimeout(() => {
        loadAudio();
        setSwitchingDev(null);
      }, 200);
    } catch (err) {
      setNote(String(err));
      setSwitchingDev(null);
    }
  };

  const handleBrightnessSlider = (nextVal: number) => {
    setBrightDraft(nextVal);
    if (brightTimerRef.current) window.clearTimeout(brightTimerRef.current);
    brightTimerRef.current = window.setTimeout(() => {
      api.setBrightness(nextVal).catch(() => {});
    }, 90);
  };

  const VolIcon = audio?.muted || volDraft === 0 ? VolumeX : volDraft < 45 ? Volume1 : Volume2;

  return (
    <div className="w-full h-full rounded-[20px] bg-[#0A0A0D]/[0.97] border border-white/[0.14] border-b-[#FB923C]/45 flex flex-col overflow-hidden select-none">
      {/* Clean Single-Purpose Audio Header */}
      <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <VolIcon className={`w-4 h-4 ${audio?.muted ? "text-[#F87171]" : "text-[#FB923C]"}`} />
          <span className="text-[13px] font-semibold text-[#FAFAFA]">Âm thanh</span>
          {audio && (
            <span className="font-mono text-[11px] text-[#FB923C] tabular">
              {audio.muted ? "Tắt" : `${volDraft}%`}
            </span>
          )}
        </div>
        <button
          type="button"
          data-testid="audio-close-btn"
          onClick={() => api.hideAudioFlyout().catch(() => {})}
          title="Đóng"
          className="w-7 h-7 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.08] flex items-center justify-center"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 min-h-0 flex flex-col p-3.5 space-y-3 overflow-y-auto">
        {/* Volume */}
        <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.08] space-y-2">
          <div className="flex items-center justify-between">
            <button
              type="button"
              data-testid="audio-mute-btn"
              onClick={handleToggleMute}
              className="flex items-center gap-2 text-[12.5px] font-semibold text-white"
            >
              <VolIcon
                className={`w-4 h-4 ${audio?.muted ? "text-[#F87171]" : "text-[#FB923C]"}`}
              />
              <span>{audio?.muted ? "Đang tắt tiếng" : "Âm lượng"}</span>
            </button>
            <span className="font-mono text-[12px] text-[#FB923C] tabular">
              {audio?.muted ? "0%" : `${volDraft}%`}
            </span>
          </div>
          <input
            type="range"
            data-testid="audio-volume-slider"
            min={0}
            max={100}
            value={volDraft}
            onChange={(e) => handleVolumeSlider(Number(e.target.value))}
            className="w-full accent-[#FB923C]"
          />
        </div>

        {/* Brightness */}
        {brightDraft !== null && (
          <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between text-[12.5px]">
              <span className="flex items-center gap-2 font-semibold text-white">
                <Sun className="w-4 h-4 text-[#FB923C]" /> Độ sáng
              </span>
              <span className="font-mono text-[12px] text-[#FB923C] tabular">{brightDraft}%</span>
            </div>
            <input
              type="range"
              data-testid="audio-brightness-slider"
              min={5}
              max={100}
              value={brightDraft}
              onChange={(e) => handleBrightnessSlider(Number(e.target.value))}
              className="w-full accent-[#FB923C]"
            />
          </div>
        )}

        {note && (
          <div className="px-3 py-1.5 rounded-xl bg-[#F87171]/15 text-[11.5px] text-[#FECACA]">
            {note}
          </div>
        )}

        {/* Output Devices */}
        <div className="space-y-1.5 flex-1">
          <div className="text-[11px] font-medium text-[#71717A]">Thiết bị phát</div>
          {(audio?.devices ?? []).length === 0 ? (
            <div className="p-3 rounded-xl bg-white/[0.025] text-[11.5px] text-[#71717A]">
              {audio?.defaultDeviceName || "PipeWire / PulseAudio"}
            </div>
          ) : (
            (audio?.devices ?? []).map((dev) => (
              <button
                key={dev.id}
                type="button"
                disabled={switchingDev === dev.id}
                onClick={() => handleSwitchDevice(dev.id)}
                className={`w-full px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 text-left text-[12px] transition-colors ${
                  dev.isDefault
                    ? "bg-[#FB923C]/16 border-[#FB923C]/42 text-white font-medium"
                    : "bg-white/[0.025] hover:bg-white/[0.06] border-white/[0.07] text-[#D4D4D8]"
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {dev.name.toLowerCase().includes("head") ||
                  dev.name.toLowerCase().includes("ear") ? (
                    <Headphones className="w-3.5 h-3.5 text-[#FB923C] shrink-0" />
                  ) : (
                    <Speaker className="w-3.5 h-3.5 text-[#FB923C] shrink-0" />
                  )}
                  <span className="truncate">{dev.name}</span>
                </span>
                {dev.isDefault && <Check className="w-3.5 h-3.5 text-[#FB923C] shrink-0" />}
              </button>
            ))
          )}
        </div>
      </div>

      <div className="px-3.5 py-2 border-t border-white/[0.08] bg-black/40 flex items-center justify-between gap-2">
        <button
          type="button"
          data-testid="audio-settings-btn"
          onClick={() => {
            api.focusMainModule("settings:sound").catch(() => {});
            api.hideAudioFlyout().catch(() => {});
          }}
          className="text-[11px] text-[#A1A1AA] hover:text-white flex items-center gap-1"
        >
          Cài đặt âm thanh <ExternalLink className="w-3 h-3 text-[#FB923C]" />
        </button>
        <button
          type="button"
          data-testid="audio-mixer-btn"
          onClick={() => {
            api.sysOpenFallbackTool("sound").catch(() => {});
            api.hideAudioFlyout().catch(() => {});
          }}
          className="text-[11px] text-[#A1A1AA] hover:text-white flex items-center gap-1"
        >
          pavucontrol <ExternalLink className="w-3 h-3 text-[#FB923C]" />
        </button>
      </div>
    </div>
  );
}
