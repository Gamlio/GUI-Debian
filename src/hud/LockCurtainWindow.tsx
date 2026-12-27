import { listen } from "@tauri-apps/api/event";
import { ArrowRight, Eye, EyeOff, Moon, Power, Shield } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import type { LockPublicState } from "../lib/types";

const WEEKDAYS_VI = [
  "CHỦ NHẬT",
  "THỨ HAI",
  "THỨ BA",
  "THỨ TƯ",
  "THỨ NĂM",
  "THỨ SÁU",
  "THỨ BẢY",
];

/**
 * Style 5 — Zen Notch Ambient OLED Lock Screen (Debian PAM unix_chkpwd / Custom BLAKE3 Password)
 * Mandatory password authentication — never unlocks on empty input.
 */
export function LockCurtainWindow() {
  const [now, setNow] = useState(() => new Date());
  const [lockState, setLockState] = useState<LockPublicState>({
    displayName: "Chủ nhân",
    authMode: "system",
    hasPin: false,
    pinLength: 0,
    showOnStartup: false,
    idleMinutes: 0,
  });
  const [secret, setSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [setupStep, setSetupStep] = useState<"create" | "confirm">("create");
  const [firstSecret, setFirstSecret] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [confirmShutdown, setConfirmShutdown] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const focusInput = useCallback(() => {
    setTimeout(() => inputRef.current?.focus(), 20);
  }, []);

  const triggerShake = useCallback((msg: string) => {
    setErrorMsg(msg);
    setShaking(true);
    setTimeout(() => setShaking(false), 380);
  }, []);

  const refreshState = useCallback(() => {
    api.getLockState().then(setLockState).catch(() => {});
  }, []);

  useEffect(() => {
    refreshState();
    focusInput();
    const tId = setInterval(() => setNow(new Date()), 1000);

    let unlisten: (() => void) | undefined;
    try {
      listen("lock_curtain-opened", () => {
        setSecret("");
        setShowSecret(false);
        setFirstSecret("");
        setSetupStep("create");
        setVerifying(false);
        setErrorMsg(null);
        setUnlocking(false);
        setConfirmShutdown(false);
        refreshState();
        focusInput();
      })
        .then((fn) => {
          unlisten = fn;
        })
        .catch(() => {});
    } catch {
      // browser preview
    }

    return () => {
      clearInterval(tId);
      unlisten?.();
    };
  }, [focusInput, refreshState]);

  const needsCustomSetup = lockState.authMode === "custom" && !lockState.hasPin;

  const tryUnlock = useCallback(
    async (candidate: string) => {
      if (unlocking || verifying) return;

      if (needsCustomSetup) {
        const clean = candidate.trim();
        if (setupStep === "create") {
          if (clean.length < 4 || clean.length > 32) {
            triggerShake("Nhập mật khẩu 4–32 ký tự");
            focusInput();
            return;
          }
          setFirstSecret(clean);
          setSecret("");
          setSetupStep("confirm");
          setErrorMsg(null);
          focusInput();
          return;
        }
        if (clean !== firstSecret) {
          setSecret("");
          setFirstSecret("");
          setSetupStep("create");
          triggerShake("Mật khẩu xác nhận không khớp");
          focusInput();
          return;
        }
        setVerifying(true);
        try {
          const updated = await api.setLockPin(clean);
          setLockState(updated);
          const ok = await api.unlockCurtain(clean);
          if (ok) {
            setUnlocking(true);
            setSecret("");
            setFirstSecret("");
            setSetupStep("create");
            setErrorMsg(null);
          }
        } catch (err) {
          triggerShake(String(err));
        } finally {
          setVerifying(false);
        }
        return;
      }

      if (candidate.length === 0) {
        triggerShake("Nhập mật khẩu để mở khóa");
        focusInput();
        return;
      }

      setVerifying(true);
      try {
        const ok = await api.unlockCurtain(candidate);
        if (ok) {
          setUnlocking(true);
          setSecret("");
          setErrorMsg(null);
        } else {
          setSecret("");
          triggerShake(
            lockState.authMode === "system"
              ? "Mật khẩu Linux không đúng"
              : "Mật khẩu không đúng"
          );
          focusInput();
        }
      } catch (err) {
        setSecret("");
        triggerShake(String(err));
        focusInput();
      } finally {
        setVerifying(false);
      }
    },
    [
      firstSecret,
      focusInput,
      lockState.authMode,
      needsCustomSetup,
      setupStep,
      triggerShake,
      unlocking,
      verifying,
    ]
  );

  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const dayNum = now.getDate();
  const monthNum = now.getMonth() + 1;
  const weekday = WEEKDAYS_VI[now.getDay()] ?? "";

  const placeholderText = needsCustomSetup
    ? setupStep === "create"
      ? "Tạo mật khẩu (4–32 ký tự)..."
      : "Nhập lại mật khẩu..."
    : lockState.authMode === "system"
    ? "Mật khẩu Linux..."
    : "Nhập mật khẩu...";

  const btnLabel = verifying
    ? "Đang kiểm tra"
    : needsCustomSetup
    ? setupStep === "create"
      ? "Tiếp tục"
      : "Lưu & Mở"
    : "Mở khóa";

  return (
    <div
      onMouseDown={(e) => {
        if (e.target !== inputRef.current) focusInput();
      }}
      className={`relative w-screen h-screen overflow-hidden select-none bg-[#050507] text-[#FAFAFA] transition-opacity duration-200 ${
        unlocking ? "opacity-0" : "opacity-100"
      }`}
    >
      {/* Zen Notch Leica Copper Ambient OLED Glow */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 56% 48% at 50% 42%, rgba(251, 146, 60, 0.10), transparent 62%), radial-gradient(ellipse 64% 52% at 18% 85%, rgba(255, 255, 255, 0.04), transparent 60%), linear-gradient(180deg, #050507 0%, #0A0A0D 55%, #050507 100%)",
        }}
      />

      {/* Center Stage: Copper Halo Ring + Password Pill */}
      <div className="relative z-10 w-full h-full flex flex-col items-center justify-center gap-8 px-6 -mt-2">
        <div className="relative w-[336px] h-[336px] flex flex-col items-center justify-center">
          <div
            className="pointer-events-none absolute -inset-10 rounded-full"
            style={{
              background:
                "radial-gradient(circle, rgba(251, 146, 60, 0.13) 26%, transparent 70%)",
            }}
          />
          <div className="pointer-events-none absolute inset-0 rounded-full border border-[#FB923C]/40 animate-silk-breathe" />
          <div className="pointer-events-none absolute inset-[17px] rounded-full border border-dashed border-white/[0.14] animate-silk-orbit" />

          <div
            className="text-[76px] font-extralight leading-none text-[#FAFAFA] tabular tracking-[0.02em] flex items-center"
          >
            <span>{hh}</span>
            <span className="mx-1.5 -mt-1.5 opacity-80">:</span>
            <span>{mm}</span>
          </div>

          <div className="mt-3 text-[12px] font-medium tracking-[0.14em] text-[#FB923C]">
            {dayNum} THÁNG {monthNum} · {weekday}
          </div>

          <div className="mt-3 flex items-center gap-2 text-[13px] text-[#D4D4D8]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#FB923C] shadow-[0_0_8px_#FB923C]" />
            <span>{lockState.displayName || "Chủ nhân"}</span>
          </div>
        </div>

        {/* Sleek Password Pill */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            tryUnlock(secret);
          }}
          className={`relative w-[436px] max-w-[92vw] h-[54px] rounded-full pl-5 pr-2 bg-[#0B0B0F]/[0.92] border border-white/[0.15] border-t-white/[0.24] shadow-[0_24px_64px_rgba(0,0,0,0.8)] backdrop-blur-2xl flex items-center justify-between gap-2 transition-colors ${
            shaking ? "animate-silk-shake border-[#F87171]/65" : "focus-within:border-[#FB923C]/55"
          }`}
        >
          <input
            ref={inputRef}
            data-testid="lock-password-input"
            type={showSecret ? "text" : "password"}
            autoComplete="current-password"
            autoFocus
            value={secret}
            onChange={(e) => {
              setSecret(e.target.value);
              setErrorMsg(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setSecret("");
                setErrorMsg(null);
              }
            }}
            placeholder={placeholderText}
            className="flex-1 min-w-0 bg-transparent text-[14px] tracking-[0.06em] text-[#FAFAFA] placeholder-[#71717A] placeholder:tracking-normal outline-none select-text"
          />

          {secret.length > 0 && (
            <button
              type="button"
              data-testid="lock-toggle-eye"
              tabIndex={-1}
              onClick={() => {
                setShowSecret((v) => !v);
                focusInput();
              }}
              title={showSecret ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              className="w-8 h-8 rounded-full text-[#A1A1AA] hover:text-white flex items-center justify-center shrink-0"
            >
              {showSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            type="submit"
            data-testid="lock-submit-btn"
            disabled={verifying}
            className="h-[38px] px-4 rounded-full bg-[#FB923C] hover:bg-[#FDBA74] disabled:opacity-65 text-[#09090B] text-[12.5px] font-bold flex items-center gap-1.5 shrink-0 transition-all"
          >
            {btnLabel} {!verifying && <ArrowRight className="w-3.5 h-3.5" />}
          </button>
        </form>

        <div className="h-5 flex items-center justify-center">
          {errorMsg && (
            <span data-testid="lock-error-msg" className="text-[12px] text-[#F87171] font-medium">
              {errorMsg}
            </span>
          )}
        </div>
      </div>

      {/* Bottom Right Compact Power & Session Lock Pill */}
      <div className="absolute bottom-6 right-8 z-20 p-1.5 rounded-full bg-[#0B0B0F]/85 border border-white/[0.12] backdrop-blur-xl flex items-center gap-1">
        <button
          type="button"
          data-testid="lock-os-btn"
          onClick={() => api.systemPower("lock").catch(() => {})}
          title="Khóa phiên hệ thống"
          className="h-8 px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.12] text-[11.5px] text-[#D4D4D8] hover:text-white flex items-center gap-1.5 transition-colors"
        >
          <Shield className="w-3.5 h-3.5 text-[#FB923C]" /> Khóa phiên
        </button>
        <button
          type="button"
          data-testid="lock-sleep-btn"
          onClick={() => api.systemPower("sleep").catch(() => {})}
          className="h-8 px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.12] text-[11.5px] text-[#D4D4D8] hover:text-white flex items-center gap-1.5 transition-colors"
        >
          <Moon className="w-3.5 h-3.5 text-[#FBBF24]" /> Ngủ
        </button>
        <button
          type="button"
          data-testid="lock-shutdown-btn"
          onClick={() => {
            if (!confirmShutdown) {
              setConfirmShutdown(true);
              setTimeout(() => setConfirmShutdown(false), 3500);
            } else {
              api.systemPower("shutdown").catch(() => {});
            }
          }}
          className="h-8 px-3 rounded-full bg-[#F87171]/12 hover:bg-[#F87171]/24 border border-[#F87171]/30 text-[11.5px] text-[#F87171] flex items-center gap-1.5 transition-colors"
        >
          <Power className="w-3.5 h-3.5" />
          {confirmShutdown ? "Xác nhận" : "Tắt máy"}
        </button>
      </div>
    </div>
  );
}
