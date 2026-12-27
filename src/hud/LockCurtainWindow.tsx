import { listen } from "@tauri-apps/api/event";
import { ArrowRight, Eye, EyeOff, Moon, Power, RotateCcw, Shield } from "lucide-react";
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
 * Approved Login 2 (Typo Minimal) + Login 1 Compact Icon Power Controls (NO redundant session text!)
 * Mandatory Debian PAM (/sbin/unix_chkpwd) or Custom BLAKE3 password verification.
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
  const [confirmPower, setConfirmPower] = useState<"restart" | "shutdown" | null>(null);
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
        setConfirmPower(null);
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

  const handlePowerConfirm = (action: "restart" | "shutdown") => {
    if (confirmPower !== action) {
      setConfirmPower(action);
      setTimeout(() => setConfirmPower((cur) => (cur === action ? null : cur)), 3500);
    } else {
      api.systemPower(action).catch(() => {});
    }
  };

  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const mo = String(now.getMonth() + 1).padStart(2, "0");
  const yyyy = now.getFullYear();
  const weekday = WEEKDAYS_VI[now.getDay()] ?? "";

  const placeholderText = needsCustomSetup
    ? setupStep === "create"
      ? "Tạo mật khẩu (4–32 ký tự)..."
      : "Nhập lại mật khẩu..."
    : lockState.authMode === "system"
    ? "Mật khẩu..."
    : "Mật khẩu riêng...";

  return (
    <div
      onMouseDown={(e) => {
        if (e.target !== inputRef.current) focusInput();
      }}
      className={`relative w-screen h-screen overflow-hidden select-none bg-[#050507] text-[#FAFAFA] transition-opacity duration-200 ${
        unlocking ? "opacity-0" : "opacity-100"
      }`}
    >
      {/* Matte Ink Subtle Warm Ambient */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 52% 44% at 50% 42%, rgba(251, 146, 60, 0.08), transparent 64%), linear-gradient(180deg, #050507 0%, #09090E 55%, #050507 100%)",
        }}
      />

      {/* Center Stage: Typo Minimal (Login 2) */}
      <div className="relative z-10 w-full h-full flex flex-col items-center justify-center px-6 -mt-4">
        <div className="text-[12px] font-semibold tracking-[0.24em] text-[#FB923C]">
          {weekday} · {dd} · {mo} · {yyyy}
        </div>

        <div
          className="mt-2 text-[118px] font-extralight leading-none text-[#FAFAFA] tracking-[-0.02em] flex items-center"
          style={{ fontVariantNumeric: "tabular-nums" }}
        >
          <span>{hh}</span>
          <span className="mx-1.5 -mt-2 text-[#FB923C] opacity-90">:</span>
          <span>{mm}</span>
        </div>

        <div className="w-12 h-[2px] rounded-full bg-[#FB923C] mt-6 mb-4 opacity-90" />

        <div className="flex items-center gap-2 text-[15px] font-medium text-[#E4E4E7]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#FB923C] shadow-[0_0_8px_#FB923C]" />
          <span>{lockState.displayName || "Chủ nhân"}</span>
        </div>

        {/* Hairline Bottom-Border Password Form (Login 2) */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            tryUnlock(secret);
          }}
          className={`mt-9 w-[360px] max-w-[88vw] pb-2 border-b-[1.5px] flex items-center gap-2 transition-colors ${
            shaking
              ? "animate-silk-shake border-[#F87171]"
              : "border-[#FB923C]/55 focus-within:border-[#FB923C]"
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
            className="flex-1 min-w-0 bg-transparent text-[15px] tracking-[0.12em] text-[#FAFAFA] placeholder-[#71717A] placeholder:tracking-normal outline-none select-text"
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
              {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          )}

          <button
            type="submit"
            data-testid="lock-submit-btn"
            disabled={verifying}
            title="Mở khóa"
            className="w-9 h-9 rounded-full bg-[#FB923C] hover:bg-[#FDBA74] disabled:opacity-60 text-[#050507] flex items-center justify-center shrink-0 transition-all"
          >
            <ArrowRight className="w-4 h-4 stroke-[2.5]" />
          </button>
        </form>

        <div className="mt-3 h-5 flex items-center justify-center">
          {errorMsg && (
            <span data-testid="lock-error-msg" className="text-[12px] text-[#F87171] font-medium">
              {errorMsg}
            </span>
          )}
        </div>
      </div>

      {/* Bottom-Right Compact Icon Power Bar (Login 1 style — ZERO redundant session text on left!) */}
      <div className="absolute bottom-6 right-8 z-20 p-1.5 rounded-full bg-[#0A0A0E]/88 border border-white/[0.11] backdrop-blur-xl flex items-center gap-1">
        <button
          type="button"
          data-testid="lock-os-btn"
          onClick={() => api.systemPower("lock").catch(() => {})}
          title="Khóa hệ thống"
          className="w-9 h-9 rounded-full bg-white/[0.04] hover:bg-white/[0.11] text-[#D4D4D8] hover:text-white flex items-center justify-center transition-colors"
        >
          <Shield className="w-4 h-4 text-[#FB923C]" />
        </button>
        <button
          type="button"
          data-testid="lock-sleep-btn"
          onClick={() => api.systemPower("sleep").catch(() => {})}
          title="Ngủ"
          className="w-9 h-9 rounded-full bg-white/[0.04] hover:bg-white/[0.11] text-[#D4D4D8] hover:text-white flex items-center justify-center transition-colors"
        >
          <Moon className="w-4 h-4 text-[#FBBF24]" />
        </button>
        <button
          type="button"
          data-testid="lock-restart-btn"
          onClick={() => handlePowerConfirm("restart")}
          title={confirmPower === "restart" ? "Bấm lần nữa để khởi động lại" : "Khởi động lại"}
          className={`h-9 rounded-full flex items-center justify-center gap-1.5 transition-all ${
            confirmPower === "restart"
              ? "px-3 bg-[#FB923C]/24 border border-[#FB923C]/50 text-[#FDBA74] text-[11.5px] font-semibold"
              : "w-9 bg-white/[0.04] hover:bg-white/[0.11] text-[#D4D4D8] hover:text-white"
          }`}
        >
          <RotateCcw className="w-4 h-4" />
          {confirmPower === "restart" && <span>Xác nhận</span>}
        </button>
        <button
          type="button"
          data-testid="lock-shutdown-btn"
          onClick={() => handlePowerConfirm("shutdown")}
          title={confirmPower === "shutdown" ? "Bấm lần nữa để tắt máy" : "Tắt máy"}
          className={`h-9 rounded-full flex items-center justify-center gap-1.5 transition-all ${
            confirmPower === "shutdown"
              ? "px-3 bg-[#F87171]/25 border border-[#F87171]/55 text-[#FECACA] text-[11.5px] font-semibold"
              : "w-9 bg-[#F87171]/12 hover:bg-[#F87171]/24 text-[#F87171]"
          }`}
        >
          <Power className="w-4 h-4" />
          {confirmPower === "shutdown" && <span>Xác nhận</span>}
        </button>
      </div>
    </div>
  );
}
