import {
  Bluetooth,
  Clock,
  Keyboard,
  Layers,
  Monitor,
  Palette,
  Printer,
  Search,
  Shield,
  Volume2,
  Wifi,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { BackdropMode, SettingsCategoryId } from "../lib/types";
import { BluetoothTab, PrintersTab } from "./settings/BluetoothPrintersTabs";
import { DisplaysTab } from "./settings/DisplaysTab";
import {
  AppsStartupTab,
  DesktopAppearanceTab,
  InputTab,
  NetworkTab,
  SoundTab,
  SystemAboutTab,
} from "./settings/OtherSettingsTabs";
import { SecurityTab } from "./settings/SecurityTab";

interface SystemSettingsViewProps {
  initialCategory?: SettingsCategoryId;
  backdrop: BackdropMode;
  onChangeBackdrop: (m: BackdropMode) => void;
  glassOpacity: number;
  onChangeGlassOpacity: (v: number) => void;
  onOpenPerfAudio: () => void;
}

interface CategoryMeta {
  id: SettingsCategoryId;
  label: string;
  tag: string;
  keywords: string;
  icon: typeof Wifi;
}

const CATEGORIES: CategoryMeta[] = [
  {
    id: "network",
    label: "Mạng & VPN",
    tag: "nmcli",
    keywords: "wifi mang ethernet vpn wireguard dns airplane",
    icon: Wifi,
  },
  {
    id: "bluetooth",
    label: "Bluetooth",
    tag: "BlueZ",
    keywords: "bluetooth tai nghe chuot ghep doi pair scan",
    icon: Bluetooth,
  },
  {
    id: "displays",
    label: "Màn hình & Đa màn",
    tag: "XRandR",
    keywords: "man hinh da man hinh display monitor hz do sang night light xoay",
    icon: Monitor,
  },
  {
    id: "printers",
    label: "Máy in & Máy quét",
    tag: "CUPS",
    keywords: "may in printer cups ipp usb airprint scan quet in thu",
    icon: Printer,
  },
  {
    id: "sound",
    label: "Âm thanh",
    tag: "PipeWire",
    keywords: "am thanh loa mic micro volume eq pulseaudio pipewire",
    icon: Volume2,
  },
  {
    id: "input",
    label: "Chuột & Bộ gõ VN",
    tag: "xinput",
    keywords: "chuot touchpad ban phim keyboard fcitx5 ibus bamboo tieng viet",
    icon: Keyboard,
  },
  {
    id: "desktop",
    label: "Desktop & Giao diện",
    tag: "GTK/HUD",
    keywords: "hinh nen wallpaper giao dien theme gtk dark dock taskbar",
    icon: Palette,
  },
  {
    id: "apps",
    label: "App mặc định & Auto",
    tag: "XDG",
    keywords: "ung dung mac dinh default browser autostart khoi dong",
    icon: Layers,
  },
  {
    id: "security",
    label: "Bảo mật & Cập nhật",
    tag: "UFW/APT",
    keywords: "bao mat tuong lua firewall ufw inbound outbound cap nhat apt mat khau pam ssh",
    icon: Shield,
  },
  {
    id: "system",
    label: "Ngày giờ & Hệ thống",
    tag: "System",
    keywords: "ngay gio mui gio ntp timezone hostname about thong tin may",
    icon: Clock,
  },
];

export function SystemSettingsView({
  initialCategory = "displays",
  backdrop,
  onChangeBackdrop,
  glassOpacity,
  onChangeGlassOpacity,
  onOpenPerfAudio,
}: SystemSettingsViewProps) {
  const [active, setActive] = useState<SettingsCategoryId>(initialCategory);
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<{ text: string; isError: boolean } | null>(null);

  useEffect(() => {
    setActive(initialCategory);
  }, [initialCategory]);

  const notify = (text: string, isError = false) => {
    setToast({ text, isError });
    window.setTimeout(() => {
      setToast((cur) => (cur?.text === text ? null : cur));
    }, 3600);
  };

  const visibleCategories = useMemo(() => {
    const qNorm = search
      .trim()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "d")
      .toLowerCase();
    if (!qNorm) return CATEGORIES;
    return CATEGORIES.filter((c) => {
      const lblNorm = c.label
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "d")
        .toLowerCase();
      return (
        lblNorm.includes(qNorm) ||
        c.tag.toLowerCase().includes(qNorm) ||
        c.keywords.includes(qNorm)
      );
    });
  }, [search]);

  return (
    <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden bg-[#060609]/60">
      {/* 10-Category Standalone Settings Sidebar */}
      <aside className="w-[246px] shrink-0 border-r border-white/[0.075] bg-[#050507]/75 p-3 flex flex-col gap-2.5 overflow-y-auto">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            data-testid="settings-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm mục cài đặt..."
            className="w-full h-8 pl-8 pr-3 rounded-xl bg-white/[0.045] border border-white/[0.08] focus:border-[#FB923C]/50 text-[12px] text-white placeholder-[#71717A] outline-none"
          />
        </div>

        <div className="space-y-1">
          {visibleCategories.map((cat) => {
            const Icon = cat.icon;
            const isOn = active === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                data-testid={`settings-cat-${cat.id}`}
                onClick={() => setActive(cat.id)}
                className={`w-full h-9 px-2.5 rounded-xl flex items-center justify-between gap-2 text-[12.5px] transition-all border ${
                  isOn
                    ? "bg-[#FB923C]/[0.16] border-[#FB923C]/45 text-white font-semibold"
                    : "bg-transparent border-transparent text-[#A1A1AA] hover:bg-white/[0.045] hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isOn ? "text-[#FB923C]" : "text-[#71717A]"
                    }`}
                  />
                  <span className="truncate">{cat.label}</span>
                </span>
                <span
                  className={`font-mono text-[9.5px] px-1.5 py-0.5 rounded-full shrink-0 ${
                    isOn
                      ? "bg-[#FB923C]/22 text-[#FDBA74]"
                      : "bg-white/[0.05] text-[#71717A]"
                  }`}
                >
                  {cat.tag}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-auto p-2.5 rounded-xl bg-white/[0.025] border border-white/[0.06] text-[10.5px] text-[#9CA3AF] leading-relaxed">
          <div className="font-semibold text-[#FDBA74] mb-0.5">Aether Standalone OS</div>
          Chạy độc lập hoàn toàn trên Debian — không yêu cầu GNOME hay KDE. Phím tắt:{" "}
          <span className="font-mono text-white">Super+I</span>
        </div>
      </aside>

      {/* Main Settings Content Panel */}
      <div className="flex-1 min-w-0 min-h-0 overflow-y-auto p-6 relative">
        {toast && (
          <div
            data-testid="settings-toast"
            className={`mb-4 px-3.5 py-2 rounded-xl border text-[12px] font-medium ${
              toast.isError
                ? "bg-[#F87171]/15 border-[#F87171]/45 text-[#FCA5A5]"
                : "bg-[#34D399]/14 border-[#34D399]/40 text-[#6EE7B7]"
            }`}
          >
            {toast.text}
          </div>
        )}

        {active === "network" && <NetworkTab onNotify={notify} />}
        {active === "bluetooth" && <BluetoothTab onNotify={notify} />}
        {active === "displays" && <DisplaysTab onNotify={notify} />}
        {active === "printers" && <PrintersTab onNotify={notify} />}
        {active === "sound" && (
          <SoundTab onNotify={notify} onOpenPerfAudio={onOpenPerfAudio} />
        )}
        {active === "input" && <InputTab onNotify={notify} />}
        {active === "desktop" && (
          <DesktopAppearanceTab
            backdrop={backdrop}
            onChangeBackdrop={onChangeBackdrop}
            glassOpacity={glassOpacity}
            onChangeGlassOpacity={onChangeGlassOpacity}
            onNotify={notify}
          />
        )}
        {active === "apps" && <AppsStartupTab onNotify={notify} />}
        {active === "security" && <SecurityTab onNotify={notify} />}
        {active === "system" && <SystemAboutTab onNotify={notify} />}
      </div>
    </div>
  );
}
