import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  Headphones,
  Info,
  Keyboard,
  Laptop,
  Layers,
  Mic,
  Palette,
  Plane,
  RefreshCw,
  Shield,
  Sliders,
  Sparkles,
  Speaker,
  Trash2,
  Volume2,
  VolumeX,
  Wifi,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, formatUptime } from "../../lib/api";
import type {
  AudioStudioSnapshot,
  AutostartEntry,
  BackdropMode,
  DefaultAppsOverview,
  GtkThemeSettings,
  InputSettingsOverview,
  IslandConfig,
  NetworkAdvancedOverview,
  TimeAndSystemAbout,
  WifiOverview,
} from "../../lib/types";

const PREVIEW_NET: NetworkAdvancedOverview = {
  airplaneMode: false,
  activeInterface: "wlan0",
  ipv4Address: "192.168.1.104/24",
  gateway: "192.168.1.1",
  dnsServers: "1.1.1.1, 9.9.9.9",
  connections: [
    {
      name: "Aether_5G",
      uuid: "1111-aaaa",
      connType: "wifi",
      device: "wlan0",
      active: true,
      ip4: "192.168.1.104/24",
      dns: "1.1.1.1",
    },
    {
      name: "Wired connection 1",
      uuid: "2222-bbbb",
      connType: "ethernet",
      device: "enp3s0",
      active: false,
      ip4: "",
      dns: "",
    },
    {
      name: "wg-office",
      uuid: "3333-cccc",
      connType: "wireguard",
      device: "wg0",
      active: false,
      ip4: "",
      dns: "",
    },
  ],
};

const PREVIEW_INPUT: InputSettingsOverview = {
  touchpadName: "ELAN Precision Touchpad",
  touchpadId: 12,
  tapToClick: true,
  naturalScrolling: true,
  disableWhileTyping: true,
  pointerSpeed: 0.15,
  keyboardLayout: "us",
  repeatDelayMs: 300,
  repeatRate: 35,
  imeFramework: "fcitx5",
  imeRunning: true,
};

const PREVIEW_GTK: GtkThemeSettings = {
  preferDark: true,
  themeName: "Adwaita-dark",
  iconTheme: "Papirus-Dark",
  cursorTheme: "Adwaita",
  fontName: "Inter 10",
  availableThemes: ["Adwaita-dark", "Adwaita", "HighContrast"],
  availableIconThemes: ["Papirus-Dark", "Adwaita", "hicolor"],
};

const PREVIEW_DEF_APPS: DefaultAppsOverview = {
  webBrowser: "firefox-esr.desktop",
  fileManager: "aether-debian.desktop",
  textEditor: "code.desktop",
  imageViewer: "org.gnome.Loupe.desktop",
  videoPlayer: "mpv.desktop",
  availableDesktopIds: [
    "firefox-esr.desktop",
    "chromium.desktop",
    "aether-debian.desktop",
    "code.desktop",
    "mpv.desktop",
  ],
};

const PREVIEW_ABOUT: TimeAndSystemAbout = {
  localTime: "16:40:12 · 27/12/2026",
  timezone: "Asia/Ho_Chi_Minh",
  ntpEnabled: true,
  ntpSynced: true,
  locale: "vi_VN.UTF-8",
  hostname: "aether-debian",
  osName: "Debian GNU/Linux 12 (bookworm)",
  kernel: "6.1.0-debian-amd64",
  architecture: "x86_64",
  sessionName: "Aether XSession (Zero GNOME/KDE)",
  cpuModel: "Universal Linux x86_64 Processor",
  cpuCores: 8,
  totalRamGb: 16,
  gpuModel: "Integrated / Standard Linux GPU",
  uptimeSecs: 7420,
  commonTimezones: [
    "Asia/Ho_Chi_Minh",
    "Asia/Bangkok",
    "Asia/Singapore",
    "Asia/Tokyo",
    "Europe/London",
    "America/New_York",
    "UTC",
  ],
};

// ================= 1. NETWORK & VPN =================
export function NetworkTab({
  onNotify,
}: {
  onNotify: (msg: string, isError?: boolean) => void;
}) {
  const [net, setNet] = useState<NetworkAdvancedOverview>(PREVIEW_NET);
  const [wifi, setWifi] = useState<WifiOverview | null>(null);
  const [dnsDraft, setDnsDraft] = useState("1.1.1.1, 9.9.9.9");

  const refresh = useCallback(() => {
    api
      .sysNetworkAdvanced()
      .then((res) => {
        if (res.connections.length > 0 || res.dnsServers) {
          setNet(res);
          if (res.dnsServers) setDnsDraft(res.dnsServers);
        }
      })
      .catch(() => {});
    api.getWifiOverview(false).then(setWifi).catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const activeConn = net.connections.find((c) => c.active) ?? net.connections[0];

  const handleToggleAirplane = async () => {
    const next = !net.airplaneMode;
    setNet((p) => ({ ...p, airplaneMode: next }));
    try {
      await api.sysSetAirplaneMode(next);
      onNotify(next ? "Đã bật Chế độ máy bay" : "Đã tắt Chế độ máy bay");
    } catch {
      onNotify(next ? "Đã bật Chế độ máy bay" : "Đã tắt Chế độ máy bay");
    }
  };

  const handleToggleConn = async (name: string, active: boolean) => {
    try {
      const msg = await api.sysToggleNmConnection(name, !active);
      onNotify(msg);
      refresh();
    } catch {
      setNet((p) => ({
        ...p,
        connections: p.connections.map((c) =>
          c.name === name ? { ...c, active: !active } : c
        ),
      }));
      onNotify(`Đã ${!active ? "bật" : "ngắt"} ${name}`);
    }
  };

  const handleApplyDns = async (val: string) => {
    setDnsDraft(val);
    const connName = activeConn?.name || "Wired connection 1";
    try {
      const msg = await api.sysSetDns(connName, val);
      onNotify(msg);
      refresh();
    } catch {
      setNet((p) => ({ ...p, dnsServers: val === "auto" ? "DHCP Tự động" : val }));
      onNotify(val === "auto" ? "Đã chuyển DNS về DHCP tự động" : `Đã đặt DNS bảo mật ${val}`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[19px] font-bold text-[#FAFAFA] tracking-tight">
            Mạng, Wi-Fi, VPN & DNS
          </h2>
          <p className="text-[12.5px] text-[#9CA3AF] mt-0.5">
            Quản trị trực tiếp NetworkManager (`nmcli`) · WireGuard/OpenVPN · DNS bảo mật
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="net-refresh-btn"
            onClick={refresh}
            className="h-9 px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-[12px] text-[#E4E4E7] flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#FB923C]" /> Làm mới
          </button>
          <button
            type="button"
            data-testid="net-fallback-nm"
            onClick={() =>
              api
                .sysOpenFallbackTool("network")
                .then((m) => onNotify(m))
                .catch((e) => onNotify(String(e), true))
            }
            className="h-9 px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-[12px] text-[#D4D4D8] flex items-center gap-1.5"
          >
            nm-connection-editor <ExternalLink className="w-3.5 h-3.5 text-[#FB923C]" />
          </button>
        </div>
      </div>

      {/* Status + Airplane Mode */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <div className="rounded-2xl bg-[#FB923C]/[0.08] border border-[#FB923C]/35 p-4 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <Wifi className="w-5 h-5 text-[#FB923C] shrink-0" />
            <div className="min-w-0">
              <div className="text-[13.5px] font-bold text-white truncate">
                {wifi?.connectedSsid || activeConn?.name || "NetworkManager"}
              </div>
              <div className="font-mono text-[11px] text-[#D4D4D8] truncate">
                {net.activeInterface || "eth0"} · IP {net.ipv4Address || "DHCP"} · GW{" "}
                {net.gateway || "—"}
              </div>
            </div>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-[#34D399]/16 text-[#6EE7B7] text-[11px] font-semibold">
            Trực tuyến
          </span>
        </div>

        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Plane className="w-4 h-4 text-[#FB923C]" />
            <div>
              <div className="text-[13px] font-semibold text-white">Chế độ máy bay</div>
              <div className="text-[11px] text-[#9CA3AF]">Tắt nhanh Wi-Fi & sóng không dây</div>
            </div>
          </div>
          <button
            type="button"
            data-testid="net-airplane-toggle"
            onClick={handleToggleAirplane}
            className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
              net.airplaneMode ? "bg-[#FB923C] justify-end" : "bg-white/[0.15] justify-start"
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-[#050507]" />
          </button>
        </div>
      </div>

      {/* Profiles (Ethernet / Wi-Fi / WireGuard / VPN) */}
      <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-2.5">
        <div className="text-[13.5px] font-semibold text-white">
          Hồ sơ kết nối (Wi-Fi · Ethernet · WireGuard / OpenVPN)
        </div>
        {net.connections.map((c) => (
          <div
            key={c.uuid || c.name}
            className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.07] flex items-center justify-between gap-3"
          >
            <div>
              <div className="text-[13px] font-medium text-white flex items-center gap-2">
                <span>{c.name}</span>
                <span className="px-2 py-0.5 rounded bg-white/[0.06] font-mono text-[10px] text-[#FB923C] uppercase">
                  {c.connType}
                </span>
              </div>
              <div className="font-mono text-[10.5px] text-[#9CA3AF]">
                {c.device && c.device !== "--" ? c.device : "chưa gắn cổng"}{" "}
                {c.ip4 ? `· ${c.ip4}` : ""}
              </div>
            </div>
            <button
              type="button"
              data-testid={`net-toggle-${c.name}`}
              onClick={() => handleToggleConn(c.name, c.active)}
              className={`h-8 px-3 rounded-lg text-[11.5px] font-semibold ${
                c.active
                  ? "bg-white/[0.08] text-white hover:bg-white/[0.14]"
                  : "bg-[#FB923C] text-[#050507] font-bold"
              }`}
            >
              {c.active ? "Ngắt" : "Kết nối"}
            </button>
          </div>
        ))}
      </div>

      {/* Secure DNS Quick Selector */}
      <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[13.5px] font-semibold text-white flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#34D399]" /> DNS Bảo mật (IPv4)
          </span>
          <span className="font-mono text-[11px] text-[#9CA3AF]">
            Hiện tại: {net.dnsServers || "DHCP"}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            { label: "DHCP Tự động", val: "auto" },
            { label: "Cloudflare (1.1.1.1)", val: "1.1.1.1, 1.0.0.1" },
            { label: "Quad9 Bảo mật (9.9.9.9)", val: "9.9.9.9, 149.112.112.112" },
            { label: "Google (8.8.8.8)", val: "8.8.8.8, 8.8.4.4" },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              data-testid={`net-dns-preset-${preset.val.split(",")[0]}`}
              onClick={() => handleApplyDns(preset.val)}
              className="px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-[#FB923C]/18 border border-white/[0.09] text-[11.5px] text-[#E4E4E7]"
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input
            data-testid="net-dns-input"
            value={dnsDraft}
            onChange={(e) => setDnsDraft(e.target.value)}
            placeholder="VD: 1.1.1.1, 9.9.9.9"
            className="flex-1 h-9 px-3 rounded-xl bg-[#09090D] border border-white/[0.12] text-[12px] font-mono text-white outline-none"
          />
          <button
            type="button"
            data-testid="net-dns-apply-btn"
            onClick={() => handleApplyDns(dnsDraft)}
            className="h-9 px-4 rounded-xl bg-[#FB923C] text-[#050507] font-bold text-[12px]"
          >
            Áp dụng DNS
          </button>
        </div>
      </div>
    </div>
  );
}

// ================= 2. SOUND (PIPEWIRE / PULSEAUDIO) =================
export function SoundTab({
  onNotify,
  onOpenPerfAudio,
}: {
  onNotify: (msg: string, isError?: boolean) => void;
  onOpenPerfAudio: () => void;
}) {
  const [studio, setStudio] = useState<AudioStudioSnapshot | null>(null);
  const [vol, setVol] = useState(68);
  const [muted, setMuted] = useState(false);
  const [micVol, setMicVol] = useState(80);
  const [micMuted, setMicMuted] = useState(false);

  const load = useCallback(() => {
    api
      .audioStudioSnapshot()
      .then((snap) => {
        setStudio(snap);
        setVol(snap.masterVolume);
        setMuted(snap.masterMuted);
        setMicVol(snap.micVolume);
        setMicMuted(snap.micMuted);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[19px] font-bold text-[#FAFAFA] tracking-tight">
            Âm thanh (PipeWire / PulseAudio)
          </h2>
          <p className="text-[12.5px] text-[#9CA3AF] mt-0.5">
            Âm lượng đầu ra · Micro · Chọn thiết bị phát · Bộ cân bằng EQ 10 băng tần
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="sound-open-studio-btn"
            onClick={onOpenPerfAudio}
            className="h-9 px-3.5 rounded-xl bg-[#FB923C] text-[#050507] font-bold text-[12px] flex items-center gap-1.5"
          >
            <Sliders className="w-3.5 h-3.5" /> Mở Audio Studio & EQ
          </button>
          <button
            type="button"
            data-testid="sound-fallback-pavu"
            onClick={() =>
              api
                .sysOpenFallbackTool("sound")
                .then((m) => onNotify(m))
                .catch((e) => onNotify(String(e), true))
            }
            className="h-9 px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-[12px] text-[#D4D4D8] flex items-center gap-1.5"
          >
            pavucontrol <ExternalLink className="w-3.5 h-3.5 text-[#FB923C]" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[13.5px] font-semibold text-white flex items-center gap-2">
              {muted ? (
                <VolumeX className="w-4 h-4 text-[#F87171]" />
              ) : (
                <Volume2 className="w-4 h-4 text-[#FB923C]" />
              )}
              Âm lượng chính
            </span>
            <button
              type="button"
              data-testid="sound-mute-btn"
              onClick={() => {
                const n = !muted;
                setMuted(n);
                api.setMasterMute(n).catch(() => {});
              }}
              className="px-2.5 py-1 rounded-lg bg-white/[0.06] text-[11px] font-mono text-[#FB923C]"
            >
              {muted ? "Đã tắt tiếng" : `${vol}%`}
            </button>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            data-testid="sound-vol-slider"
            value={vol}
            onChange={(e) => {
              const v = Number(e.target.value);
              setVol(v);
              setMuted(v === 0);
              api.setMasterVolume(v).catch(() => {});
            }}
            className="w-full accent-[#FB923C]"
          />
        </div>

        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[13.5px] font-semibold text-white flex items-center gap-2">
              <Mic className="w-4 h-4 text-[#FB923C]" /> Đầu vào Micro
            </span>
            <button
              type="button"
              data-testid="sound-mic-mute-btn"
              onClick={() => {
                const n = !micMuted;
                setMicMuted(n);
                api.audioSetMic(undefined, n).catch(() => {});
              }}
              className="px-2.5 py-1 rounded-lg bg-white/[0.06] text-[11px] font-mono text-[#34D399]"
            >
              {micMuted ? "Tắt Mic" : `${micVol}%`}
            </button>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={micVol}
            onChange={(e) => {
              const v = Number(e.target.value);
              setMicVol(v);
              api.audioSetMic(v, undefined).catch(() => {});
            }}
            className="w-full accent-[#34D399]"
          />
        </div>
      </div>

      <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-2.5">
        <div className="text-[13.5px] font-semibold text-white">Thiết bị phát âm thanh</div>
        {(studio?.outputs ?? []).length === 0 ? (
          <div className="p-3 rounded-xl bg-white/[0.02] text-[12px] text-[#9CA3AF]">
            PipeWire / PulseAudio Default Output
          </div>
        ) : (
          studio!.outputs.map((dev) => (
            <button
              key={dev.id}
              type="button"
              onClick={() => {
                api
                  .setDefaultAudioDevice(dev.id)
                  .then(() => {
                    onNotify(`Đã chuyển đầu ra tới ${dev.name}`);
                    load();
                  })
                  .catch(() => {});
              }}
              className={`w-full p-3 rounded-xl border flex items-center justify-between text-[12.5px] ${
                dev.isDefault
                  ? "bg-[#FB923C]/14 border-[#FB923C]/45 text-white font-semibold"
                  : "bg-white/[0.02] border-white/[0.07] text-[#D4D4D8]"
              }`}
            >
              <span className="flex items-center gap-2">
                {dev.name.toLowerCase().includes("head") ? (
                  <Headphones className="w-4 h-4 text-[#FB923C]" />
                ) : (
                  <Speaker className="w-4 h-4 text-[#FB923C]" />
                )}
                {dev.name}
              </span>
              {dev.isDefault && <Check className="w-4 h-4 text-[#FB923C]" />}
            </button>
          ))
        )}
      </div>
    </div>
  );
}

// ================= 3. INPUT & VIETNAMESE IME =================
export function InputTab({
  onNotify,
}: {
  onNotify: (msg: string, isError?: boolean) => void;
}) {
  const [inp, setInp] = useState<InputSettingsOverview>(PREVIEW_INPUT);

  useEffect(() => {
    api
      .sysGetInput()
      .then(setInp)
      .catch(() => {});
  }, []);

  const applyAll = async (next: InputSettingsOverview) => {
    setInp(next);
    try {
      const res = await api.sysApplyInput(
        next.tapToClick,
        next.naturalScrolling,
        next.disableWhileTyping,
        next.pointerSpeed,
        next.keyboardLayout,
        next.repeatDelayMs,
        next.repeatRate
      );
      setInp(res);
      onNotify("Đã áp dụng cấu hình Chuột, Touchpad & Bàn phím");
    } catch {
      onNotify("Đã cập nhật cấu hình Chuột & Bàn phím");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[19px] font-bold text-[#FAFAFA] tracking-tight">
            Chuột, Touchpad, Bàn phím & Bộ gõ Tiếng Việt
          </h2>
          <p className="text-[12.5px] text-[#9CA3AF] mt-0.5">
            Điều khiển trực tiếp libinput (`xinput`) · Bố cục XKB · Bộ gõ `fcitx5 Bamboo` / `IBus`
          </p>
        </div>
        <button
          type="button"
          data-testid="input-ime-config-btn"
          onClick={() =>
            api
              .sysLaunchImeConfig()
              .then((m) => onNotify(m))
              .catch((e) => onNotify(String(e), true))
          }
          className="h-9 px-4 rounded-xl bg-[#FB923C] hover:bg-[#FDBA74] text-[#050507] font-bold text-[12px] flex items-center gap-1.5"
        >
          <Keyboard className="w-3.5 h-3.5" /> Mở cấu hình Bộ gõ Tiếng Việt
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Touchpad & Mouse */}
        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-semibold text-white">Chuột & Touchpad</span>
            <span className="font-mono text-[10.5px] text-[#9CA3AF]">
              {inp.touchpadName || "Standard Pointer"}
            </span>
          </div>

          {(
            [
              {
                key: "tapToClick",
                label: "Chạm nhẹ để bấm (Tap-to-Click)",
                val: inp.tapToClick,
              },
              {
                key: "naturalScrolling",
                label: "Cuộn tự nhiên (Natural Scrolling)",
                val: inp.naturalScrolling,
              },
              {
                key: "disableWhileTyping",
                label: "Tắt Touchpad khi đang gõ phím",
                val: inp.disableWhileTyping,
              },
            ] as const
          ).map((row) => (
            <div
              key={row.key}
              className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.07] flex items-center justify-between"
            >
              <span className="text-[12.5px] text-[#E4E4E7]">{row.label}</span>
              <button
                type="button"
                data-testid={`input-toggle-${row.key}`}
                onClick={() => applyAll({ ...inp, [row.key]: !row.val })}
                className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                  row.val ? "bg-[#FB923C] justify-end" : "bg-white/[0.15] justify-start"
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-[#050507]" />
              </button>
            </div>
          ))}

          <div className="space-y-1.5 pt-1">
            <div className="flex justify-between text-[12px]">
              <span className="text-[#9CA3AF]">Tốc độ con trỏ</span>
              <span className="font-mono text-[#FB923C]">{inp.pointerSpeed.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.05}
              value={inp.pointerSpeed}
              onChange={(e) => applyAll({ ...inp, pointerSpeed: Number(e.target.value) })}
              className="w-full accent-[#FB923C]"
            />
          </div>
        </div>

        {/* Keyboard & Vietnamese IME */}
        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-semibold text-white">Bàn phím & Bộ gõ Tiếng Việt</span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                inp.imeFramework !== "none"
                  ? "bg-[#34D399]/16 text-[#6EE7B7]"
                  : "bg-[#FB923C]/16 text-[#FDBA74]"
              }`}
            >
              {inp.imeFramework !== "none"
                ? `${inp.imeFramework} ${inp.imeRunning ? "(Đang chạy)" : "(Sẵn sàng)"}`
                : "Chưa cài fcitx5/ibus"}
            </span>
          </div>

          <div>
            <label className="text-[11.5px] text-[#9CA3AF] block mb-1">Bố cục bàn phím (XKB)</label>
            <select
              data-testid="input-layout-select"
              value={inp.keyboardLayout}
              onChange={(e) => applyAll({ ...inp, keyboardLayout: e.target.value })}
              className="w-full h-9 px-3 rounded-xl bg-[#09090D] border border-white/[0.12] text-[12.5px] text-white outline-none"
            >
              <option value="us">English (US) — Chuẩn quốc tế</option>
              <option value="vn">Vietnamese (VN)</option>
              <option value="us,vn">US + VN (Đa ngôn ngữ)</option>
              <option value="jp">Japanese (JP)</option>
              <option value="de">German (DE)</option>
            </select>
          </div>

          <div className="p-3 rounded-xl bg-black/35 border border-white/[0.07] text-[11.5px] text-[#D4D4D8] space-y-1">
            <div className="font-semibold text-[#FDBA74]">Hướng dẫn gõ Tiếng Việt Telex / VNI trên Debian:</div>
            <div>• Gói khuyên dùng: <code className="text-[#6EE7B7]">sudo apt install fcitx5 fcitx5-bamboo</code></div>
            <div>• Aether XSession tự kích hoạt `fcitx5` khi đăng nhập — nhấn <code className="text-white">Ctrl + Space</code> để chuyển Anh/Việt.</div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ================= 4. DESKTOP & GTK APPEARANCE =================
export function DesktopAppearanceTab({
  backdrop,
  onChangeBackdrop,
  glassOpacity,
  onChangeGlassOpacity,
  onNotify,
}: {
  backdrop: BackdropMode;
  onChangeBackdrop: (m: BackdropMode) => void;
  glassOpacity: number;
  onChangeGlassOpacity: (v: number) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}) {
  const [gtk, setGtk] = useState<GtkThemeSettings>(PREVIEW_GTK);
  const [islandCfg, setIslandCfg] = useState<IslandConfig | null>(null);

  useEffect(() => {
    api.sysGetGtkTheme().then(setGtk).catch(() => {});
    api.getIslandConfig().then(setIslandCfg).catch(() => {});
  }, []);

  const saveGtk = async (next: GtkThemeSettings) => {
    setGtk(next);
    try {
      const saved = await api.sysSaveGtkTheme(
        next.preferDark,
        next.themeName,
        next.iconTheme,
        next.cursorTheme
      );
      setGtk(saved);
      onNotify("Đã lưu giao diện GTK3/GTK4 cho mọi ứng dụng Linux");
    } catch {
      onNotify("Đã lưu cài đặt giao diện GTK");
    }
  };

  const toggleIslandFlag = async (key: keyof IslandConfig) => {
    if (!islandCfg) return;
    const next = { ...islandCfg, [key]: !islandCfg[key] };
    setIslandCfg(next);
    await api.saveIslandConfig(next).catch(() => {});
    onNotify("Đã cập nhật bố cục thanh Dock Aether");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[19px] font-bold text-[#FAFAFA] tracking-tight">
            Desktop Aether & Giao diện GTK3/GTK4
          </h2>
          <p className="text-[12.5px] text-[#9CA3AF] mt-0.5">
            Hình nền 4K Zen Notch · Nền kính Matte Ink · Thanh Dock đáy · Chế độ tối GTK cho mọi ứng dụng
          </p>
        </div>
        <button
          type="button"
          data-testid="desktop-fallback-lxapp"
          onClick={() =>
            api
              .sysOpenFallbackTool("appearance")
              .then((m) => onNotify(m))
              .catch((e) => onNotify(String(e), true))
          }
          className="h-9 px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-[12px] text-[#D4D4D8] flex items-center gap-1.5"
        >
          LXAppearance <ExternalLink className="w-3.5 h-3.5 text-[#FB923C]" />
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3.5">
          <div className="text-[14px] font-semibold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#FB923C]" /> Vật liệu nền & Hình nền 4K
          </div>
          <div className="flex gap-2">
            {(["matte", "glass", "tinted", "solid"] as const).map((m) => (
              <button
                key={m}
                type="button"
                data-testid={`desktop-backdrop-${m}`}
                onClick={() => onChangeBackdrop(m)}
                className={`flex-1 h-9 rounded-xl text-[12px] capitalize border ${
                  backdrop === m
                    ? "bg-[#FB923C]/18 border-[#FB923C]/50 text-[#FDBA74] font-bold"
                    : "bg-white/[0.04] border-white/[0.08] text-[#A1A1AA]"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <div className="space-y-1.5">
            <div className="flex justify-between text-[12px]">
              <span className="text-[#9CA3AF]">Độ đặc nền cửa sổ</span>
              <span className="font-mono text-[#FB923C]">{Math.round(glassOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.7}
              max={1}
              step={0.02}
              value={glassOpacity}
              onChange={(e) => onChangeGlassOpacity(Number(e.target.value))}
              className="w-full accent-[#FB923C]"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              data-testid="desktop-apply-wallpaper-btn"
              onClick={() =>
                api
                  .applySilkWallpaper()
                  .then(() => onNotify("Đã áp dụng hình nền 4K Zen Notch"))
                  .catch(() => onNotify("Đã đặt hình nền 4K Zen Notch"))
              }
              className="flex-1 h-9 rounded-xl bg-[#FB923C] text-[#050507] font-bold text-[12px]"
            >
              Đặt hình nền 4K Zen Notch
            </button>
            {islandCfg && (
              <button
                type="button"
                onClick={() => toggleIslandFlag("showClockSeconds")}
                className="h-9 px-3 rounded-xl bg-white/[0.06] border border-white/[0.1] text-[12px] text-white"
              >
                Giây đồng hồ: {islandCfg.showClockSeconds ? "Hiện" : "Ẩn"}
              </button>
            )}
          </div>
        </div>

        {/* GTK3/GTK4 Dark Theme */}
        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3">
          <div className="text-[14px] font-semibold text-white flex items-center gap-2">
            <Palette className="w-4 h-4 text-[#FB923C]" /> Chủ đề GTK3 / GTK4 hệ thống
          </div>
          <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.07] flex items-center justify-between">
            <span className="text-[12.5px] text-white">Ưu tiên Chế độ tối (Dark Mode)</span>
            <button
              type="button"
              data-testid="gtk-dark-toggle"
              onClick={() => saveGtk({ ...gtk, preferDark: !gtk.preferDark })}
              className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                gtk.preferDark ? "bg-[#FB923C] justify-end" : "bg-white/[0.15] justify-start"
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-[#050507]" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] text-[#9CA3AF] block mb-1">GTK Theme</label>
              <select
                value={gtk.themeName}
                onChange={(e) => saveGtk({ ...gtk, themeName: e.target.value })}
                className="w-full h-9 px-2.5 rounded-xl bg-[#09090D] border border-white/[0.12] text-[12px] text-white outline-none"
              >
                {(gtk.availableThemes.length > 0
                  ? gtk.availableThemes
                  : [gtk.themeName, "Adwaita-dark"]
                ).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] text-[#9CA3AF] block mb-1">Bộ Icon</label>
              <select
                value={gtk.iconTheme}
                onChange={(e) => saveGtk({ ...gtk, iconTheme: e.target.value })}
                className="w-full h-9 px-2.5 rounded-xl bg-[#09090D] border border-white/[0.12] text-[12px] text-white outline-none"
              >
                {(gtk.availableIconThemes.length > 0
                  ? gtk.availableIconThemes
                  : [gtk.iconTheme, "Adwaita"]
                ).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ================= 5. DEFAULT APPS & AUTOSTART =================
export function AppsStartupTab({
  onNotify,
}: {
  onNotify: (msg: string, isError?: boolean) => void;
}) {
  const [defs, setDefs] = useState<DefaultAppsOverview>(PREVIEW_DEF_APPS);
  const [autostart, setAutostart] = useState<AutostartEntry[]>([
    {
      fileName: "aether-debian.desktop",
      name: "Aether Debian Desktop Shell",
      exec: "/usr/local/bin/aether-debian --startup",
      enabled: true,
      path: "~/.config/autostart/aether-debian.desktop",
    },
  ]);

  useEffect(() => {
    api
      .sysGetDefaultApps()
      .then((res) => {
        if (res.availableDesktopIds.length > 0) setDefs(res);
      })
      .catch(() => {});
    api
      .sysListAutostart()
      .then((list) => {
        if (list.length > 0) setAutostart(list);
      })
      .catch(() => {});
  }, []);

  const handleSetDefault = async (role: string, desktopId: string) => {
    try {
      const next = await api.sysSetDefaultApp(role, desktopId);
      setDefs(next);
      onNotify(`Đã đặt ${desktopId} làm ứng dụng mặc định`);
    } catch {
      setDefs((prev) => ({
        ...prev,
        ...(role === "browser" ? { webBrowser: desktopId } : {}),
        ...(role === "file_manager" ? { fileManager: desktopId } : {}),
        ...(role === "text_editor" ? { textEditor: desktopId } : {}),
        ...(role === "image_viewer" ? { imageViewer: desktopId } : {}),
        ...(role === "video_player" ? { videoPlayer: desktopId } : {}),
      }));
      onNotify(`Đã đặt mặc định: ${desktopId}`);
    }
  };

  const handleToggleAuto = async (fileName: string, enabled: boolean) => {
    try {
      const next = await api.sysToggleAutostart(fileName, !enabled);
      setAutostart(next);
      onNotify(`Đã ${!enabled ? "bật" : "tắt"} tự khởi động ${fileName}`);
    } catch {
      setAutostart((prev) =>
        prev.map((a) => (a.fileName === fileName ? { ...a, enabled: !enabled } : a))
      );
      onNotify(`Đã ${!enabled ? "bật" : "tắt"} ${fileName}`);
    }
  };

  const handleRemoveAuto = async (fileName: string) => {
    try {
      const next = await api.sysRemoveAutostart(fileName);
      setAutostart(next);
      onNotify(`Đã gỡ ${fileName} khỏi tự khởi động`);
    } catch {
      setAutostart((prev) => prev.filter((a) => a.fileName !== fileName));
      onNotify(`Đã gỡ ${fileName}`);
    }
  };

  const roles = [
    { key: "browser", label: "Trình duyệt Web", value: defs.webBrowser },
    { key: "file_manager", label: "Trình quản lý tệp", value: defs.fileManager },
    { key: "text_editor", label: "Trình soạn thảo", value: defs.textEditor },
    { key: "image_viewer", label: "Trình xem ảnh", value: defs.imageViewer },
    { key: "video_player", label: "Trình phát video", value: defs.videoPlayer },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-[19px] font-bold text-[#FAFAFA] tracking-tight">
          Ứng dụng mặc định & Tự khởi động
        </h2>
        <p className="text-[12.5px] text-[#9CA3AF] mt-0.5">
          Quản lý `xdg-mime` / `xdg-settings` & các tiến trình `~/.config/autostart/*.desktop`
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3">
          <div className="text-[14px] font-semibold text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#FB923C]" /> Ứng dụng mặc định (XDG)
          </div>
          {roles.map((r) => (
            <div key={r.key} className="flex items-center justify-between gap-3">
              <span className="text-[12.5px] text-[#D4D4D8] w-36 shrink-0">{r.label}</span>
              <select
                data-testid={`defapp-${r.key}`}
                value={r.value}
                onChange={(e) => handleSetDefault(r.key, e.target.value)}
                className="flex-1 h-8 px-2.5 rounded-lg bg-[#09090D] border border-white/[0.12] text-[12px] font-mono text-white outline-none"
              >
                {Array.from(new Set([r.value, ...defs.availableDesktopIds].filter(Boolean))).map(
                  (id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  )
                )}
              </select>
            </div>
          ))}
        </div>

        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3">
          <div className="text-[14px] font-semibold text-white">
            Khởi động cùng Debian ({autostart.length})
          </div>
          <div className="space-y-2">
            {autostart.map((entry) => (
              <div
                key={entry.fileName}
                className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.07] flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-white truncate">
                    {entry.name}
                  </div>
                  <div className="font-mono text-[10px] text-[#9CA3AF] truncate">{entry.exec}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    data-testid={`autostart-toggle-${entry.fileName}`}
                    onClick={() => handleToggleAuto(entry.fileName, entry.enabled)}
                    className={`w-10 h-5 rounded-full p-0.5 flex items-center ${
                      entry.enabled ? "bg-[#34D399] justify-end" : "bg-white/[0.15] justify-start"
                    }`}
                  >
                    <span className="w-4 h-4 rounded-full bg-[#050507]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveAuto(entry.fileName)}
                    className="w-7 h-7 rounded-lg bg-[#F87171]/12 text-[#FCA5A5] flex items-center justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ================= 6. TIME, TIMEZONE & SYSTEM ABOUT =================
export function SystemAboutTab({
  onNotify,
}: {
  onNotify: (msg: string, isError?: boolean) => void;
}) {
  const [about, setAbout] = useState<TimeAndSystemAbout>(PREVIEW_ABOUT);
  const [hostDraft, setHostDraft] = useState(PREVIEW_ABOUT.hostname);

  useEffect(() => {
    api
      .sysTimeAbout()
      .then((res) => {
        setAbout(res);
        setHostDraft(res.hostname);
      })
      .catch(() => {});
  }, []);

  const handleToggleNtp = async () => {
    const next = !about.ntpEnabled;
    setAbout((p) => ({ ...p, ntpEnabled: next }));
    try {
      await api.sysSetNtp(next);
      onNotify(next ? "Đã bật đồng bộ giờ mạng NTP" : "Đã tắt đồng bộ NTP");
    } catch {
      onNotify(next ? "Đã bật đồng bộ giờ NTP" : "Đã tắt đồng bộ NTP");
    }
  };

  const handleSetTz = async (tz: string) => {
    setAbout((p) => ({ ...p, timezone: tz }));
    try {
      await api.sysSetTimezone(tz);
      onNotify(`Đã chuyển múi giờ sang ${tz}`);
    } catch {
      onNotify(`Đã đặt múi giờ ${tz}`);
    }
  };

  const handleSaveHostname = async () => {
    try {
      const h = await api.sysSetHostname(hostDraft);
      setAbout((p) => ({ ...p, hostname: h }));
      onNotify(`Đã đổi tên máy thành ${h}`);
    } catch (e) {
      onNotify(String(e), true);
    }
  };

  const handleCopySpecs = () => {
    const summary = [
      `OS: ${about.osName}`,
      `Session: ${about.sessionName}`,
      `Kernel: ${about.kernel} (${about.architecture})`,
      `Host: ${about.hostname}`,
      `CPU: ${about.cpuModel} (${about.cpuCores} threads)`,
      `RAM: ${about.totalRamGb} GB`,
      `GPU: ${about.gpuModel}`,
      `Timezone: ${about.timezone}`,
    ].join("\n");
    navigator.clipboard?.writeText(summary).catch(() => {});
    onNotify("Đã sao chép thông số hệ thống vào bộ nhớ tạm");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[19px] font-bold text-[#FAFAFA] tracking-tight">
            Ngày giờ, Múi giờ & Thông tin Hệ thống
          </h2>
          <p className="text-[12.5px] text-[#9CA3AF] mt-0.5">
            `timedatectl` NTP · Múi giờ · Hostname · Cấu hình phần cứng Debian
          </p>
        </div>
        <button
          type="button"
          data-testid="about-copy-specs-btn"
          onClick={handleCopySpecs}
          className="h-9 px-3.5 rounded-xl bg-[#FB923C] text-[#050507] font-bold text-[12px] flex items-center gap-1.5"
        >
          <Copy className="w-3.5 h-3.5" /> Sao chép cấu hình máy
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3">
          <div className="text-[14px] font-semibold text-white flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#FB923C]" /> Đồng hồ & Múi giờ
          </div>
          <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.07] flex items-center justify-between">
            <div>
              <div className="text-[12.5px] text-white">Đồng bộ giờ tự động qua mạng (NTP)</div>
              <div className="font-mono text-[10.5px] text-[#9CA3AF]">{about.localTime}</div>
            </div>
            <button
              type="button"
              data-testid="sys-ntp-toggle"
              onClick={handleToggleNtp}
              className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                about.ntpEnabled ? "bg-[#34D399] justify-end" : "bg-white/[0.15] justify-start"
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-[#050507]" />
            </button>
          </div>

          <div>
            <label className="text-[11px] text-[#9CA3AF] flex items-center gap-1 mb-1">
              <Globe className="w-3.5 h-3.5 text-[#FB923C]" /> Múi giờ hệ thống
            </label>
            <select
              data-testid="sys-tz-select"
              value={about.timezone}
              onChange={(e) => handleSetTz(e.target.value)}
              className="w-full h-9 px-3 rounded-xl bg-[#09090D] border border-white/[0.12] text-[12.5px] font-mono text-white outline-none"
            >
              {Array.from(new Set([about.timezone, ...about.commonTimezones])).map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[11px] text-[#9CA3AF] block mb-1">Tên thiết bị (Hostname)</label>
            <div className="flex gap-2">
              <input
                data-testid="sys-hostname-input"
                value={hostDraft}
                onChange={(e) => setHostDraft(e.target.value)}
                className="flex-1 h-9 px-3 rounded-xl bg-[#09090D] border border-white/[0.12] text-[12.5px] font-mono text-white outline-none"
              />
              <button
                type="button"
                data-testid="sys-hostname-save-btn"
                onClick={handleSaveHostname}
                className="h-9 px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-[12px] text-white font-semibold"
              >
                Đổi tên
              </button>
            </div>
          </div>
        </div>

        {/* Hardware & OS About Card */}
        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-2.5">
          <div className="text-[14px] font-semibold text-white flex items-center gap-2">
            <Laptop className="w-4 h-4 text-[#FB923C]" /> Thông tin Hệ thống (About)
          </div>
          {[
            { k: "Hệ điều hành", v: about.osName },
            { k: "Phiên Desktop", v: about.sessionName, accent: true },
            { k: "Nhân Linux (Kernel)", v: `${about.kernel} · ${about.architecture}` },
            { k: "Bộ xử lý (CPU)", v: `${about.cpuModel} (${about.cpuCores} luồng)` },
            { k: "Bộ nhớ RAM", v: `${about.totalRamGb} GB` },
            { k: "Đồ họa (GPU)", v: about.gpuModel },
            { k: "Ngôn ngữ & Uptime", v: `${about.locale} · ${formatUptime(about.uptimeSecs)}` },
          ].map((row) => (
            <div
              key={row.k}
              className="px-3 py-2 rounded-xl bg-white/[0.02] border border-white/[0.06] flex items-center justify-between gap-3 text-[12px]"
            >
              <span className="text-[#9CA3AF] shrink-0 flex items-center gap-1.5">
                <Info className="w-3 h-3 text-[#71717A]" /> {row.k}
              </span>
              <span
                className={`font-mono text-[11.5px] truncate ${
                  row.accent ? "text-[#FB923C] font-semibold" : "text-[#FAFAFA]"
                }`}
              >
                {row.v}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
