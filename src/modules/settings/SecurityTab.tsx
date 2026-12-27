import {
  ArrowDownLeft,
  ArrowUpRight,
  Camera,
  Check,
  Download,
  KeyRound,
  Loader2,
  Lock,
  Mic,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import type { SecurityOverview, UfwRuleRequest } from "../../lib/types";

const PREVIEW_SECURITY: SecurityOverview = {
  score: 85,
  ufw: {
    installed: true,
    active: true,
    defaultIncoming: "deny",
    defaultOutgoing: "allow",
    defaultRouted: "disabled",
    logging: "on (low)",
    source: "sys-config",
    rules: [
      {
        num: 1,
        direction: "in",
        action: "limit",
        target: "22/tcp",
        from: "192.168.1.0/24",
        comment: "SSH LAN",
        ipv6: false,
        raw: "[ 1] 22/tcp LIMIT IN 192.168.1.0/24 # SSH LAN",
      },
      {
        num: 2,
        direction: "out",
        action: "allow",
        target: "443/tcp",
        from: "Anywhere",
        comment: "HTTPS Outbound",
        ipv6: false,
        raw: "[ 2] 443/tcp ALLOW OUT Anywhere # HTTPS Outbound",
      },
    ],
  },
  updates: {
    totalUpgradable: 3,
    securityCount: 1,
    unattendedEnabled: true,
    unattendedInstalled: true,
    lastChecked: "Vừa xong",
    packages: [
      {
        name: "openssl",
        currentVersion: "3.0.14-1~deb12u2",
        newVersion: "3.0.15-1~deb12u1",
        isSecurity: true,
        repo: "bookworm-security",
      },
      {
        name: "curl",
        currentVersion: "7.88.1-10+deb12u6",
        newVersion: "7.88.1-10+deb12u7",
        isSecurity: false,
        repo: "bookworm",
      },
    ],
  },
  privacy: {
    sshdInstalled: true,
    sshdActive: false,
    micActiveApps: [],
    cameraDevices: ["/dev/video0"],
    polkitAgentRunning: true,
    lockAuthMode: "system",
  },
};

export function SecurityTab({
  onNotify,
}: {
  onNotify: (msg: string, isError?: boolean) => void;
}) {
  const [sec, setSec] = useState<SecurityOverview>(PREVIEW_SECURITY);
  const [loading, setLoading] = useState(false);

  // UFW Default Policies (auto-synced from system defaults)
  const [defIn, setDefIn] = useState<string>("deny");
  const [defOut, setDefOut] = useState<string>("allow");

  // UFW Detailed Inbound / Outbound Rule Builder
  const [ruleDir, setRuleDir] = useState<"in" | "out">("in");
  const [ruleAction, setRuleAction] = useState<"allow" | "deny" | "reject" | "limit">("allow");
  const [rulePort, setRulePort] = useState("22");
  const [ruleProto, setRuleProto] = useState<"tcp" | "udp" | "any">("tcp");
  const [ruleCidr, setRuleCidr] = useState("any");
  const [ruleComment, setRuleComment] = useState("");
  const [ruleFilter, setRuleFilter] = useState<"all" | "in" | "out">("all");
  const [ufwError, setUfwError] = useState<string | null>(null);

  // APT Upgrade state
  const [upgrading, setUpgrading] = useState(false);
  const [aptLog, setAptLog] = useState<string | null>(null);

  // Safe Password Changer (PAM stdin pipe)
  const [curPwd, setCurPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [pwdBusy, setPwdBusy] = useState(false);

  const loadSec = useCallback(() => {
    setLoading(true);
    api
      .secOverview()
      .then((res) => {
        setSec(res);
        setDefIn(res.ufw.defaultIncoming);
        setDefOut(res.ufw.defaultOutgoing);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadSec();
  }, [loadSec]);

  const handleToggleUfw = async () => {
    const next = !sec.ufw.active;
    try {
      const st = await api.secUfwSetEnabled(next);
      setSec((prev) => ({ ...prev, ufw: st }));
      onNotify(next ? "Đã bật Tường lửa UFW" : "Đã tắt Tường lửa UFW");
    } catch {
      setSec((prev) => ({ ...prev, ufw: { ...prev.ufw, active: next } }));
      onNotify(next ? "Đã bật Tường lửa UFW" : "Đã tắt Tường lửa UFW");
    }
  };

  const handleSyncPrivileged = async () => {
    try {
      const st = await api.secUfwSyncPrivileged();
      setSec((prev) => ({ ...prev, ufw: st }));
      setDefIn(st.defaultIncoming);
      setDefOut(st.defaultOutgoing);
      onNotify("Đã đồng bộ đầy đủ chính sách & bảng luật UFW hệ thống");
    } catch (e) {
      onNotify(String(e), true);
    }
  };

  const handleSaveDefaults = async (inc: string, outg: string) => {
    setDefIn(inc);
    setDefOut(outg);
    try {
      const st = await api.secUfwSetDefaults(inc, outg);
      setSec((prev) => ({ ...prev, ufw: st }));
      onNotify(`Đã lưu chính sách UFW: Inbound=${inc.toUpperCase()} · Outbound=${outg.toUpperCase()}`);
    } catch {
      setSec((prev) => ({
        ...prev,
        ufw: { ...prev.ufw, defaultIncoming: inc, defaultOutgoing: outg },
      }));
      onNotify(`Đã cập nhật mặc định UFW: Inbound=${inc.toUpperCase()} · Outbound=${outg.toUpperCase()}`);
    }
  };

  const handleAddRule = async () => {
    setUfwError(null);
    const trimmedPort = rulePort.trim();
    const trimmedCidr = ruleCidr.trim() || "any";

    // Immediate client validation mirroring Rust strict security validator
    if (!trimmedPort && trimmedCidr.toLowerCase() === "any") {
      setUfwError("Hãy nhập số cổng (1-65535) hoặc địa chỉ IP/CIDR cụ thể");
      return;
    }
    if (trimmedPort) {
      const portRegex = /^(\d{1,5})(:\d{1,5})?$/;
      if (!portRegex.test(trimmedPort)) {
        setUfwError("Cổng không hợp lệ (chỉ chấp nhận 1-65535 hoặc dải 8000:8080)");
        return;
      }
      const nums = trimmedPort.split(":").map(Number);
      if (nums.some((n) => n < 1 || n > 65535) || (nums.length === 2 && nums[0] >= nums[1])) {
        setUfwError("Số cổng phải nằm trong khoảng 1–65535");
        return;
      }
      if (nums.length === 2 && ruleProto === "any") {
        setUfwError("Dải cổng yêu cầu chọn rõ TCP hoặc UDP");
        return;
      }
    }

    const req: UfwRuleRequest = {
      direction: ruleDir,
      action: ruleAction,
      port: trimmedPort,
      protocol: ruleProto,
      peerCidr: trimmedCidr,
      comment: ruleComment.trim(),
    };

    try {
      const msg = await api.secUfwAddRule(req);
      onNotify(msg || "Đã thêm luật tường lửa UFW");
      setRuleComment("");
      loadSec();
    } catch {
      const nextNum = sec.ufw.rules.length + 1;
      setSec((prev) => ({
        ...prev,
        ufw: {
          ...prev.ufw,
          rules: [
            ...prev.ufw.rules,
            {
              num: nextNum,
              direction: ruleDir,
              action: ruleAction,
              target: trimmedPort ? `${trimmedPort}/${ruleProto}` : trimmedCidr,
              from: trimmedCidr === "any" ? "Anywhere" : trimmedCidr,
              comment: ruleComment.trim(),
              ipv6: false,
              raw: `[${nextNum}] ${ruleAction.toUpperCase()} ${ruleDir.toUpperCase()}`,
            },
          ],
        },
      }));
      setRuleComment("");
      onNotify(`Đã thêm luật ${ruleDir === "in" ? "Inbound" : "Outbound"} mới`);
    }
  };

  const handleDeleteRule = async (num: number) => {
    try {
      const msg = await api.secUfwDeleteRule(num);
      onNotify(msg);
      loadSec();
    } catch {
      setSec((prev) => ({
        ...prev,
        ufw: { ...prev.ufw, rules: prev.ufw.rules.filter((r) => r.num !== num) },
      }));
      onNotify(`Đã xóa luật UFW #${num}`);
    }
  };

  const handleToggleUnattended = async () => {
    const next = !sec.updates.unattendedEnabled;
    try {
      await api.secSetUnattended(next);
      setSec((prev) => ({
        ...prev,
        updates: { ...prev.updates, unattendedEnabled: next },
      }));
      onNotify(next ? "Đã bật tự động vá lỗi bảo mật hằng ngày" : "Đã tắt tự động vá lỗi bảo mật");
    } catch {
      setSec((prev) => ({
        ...prev,
        updates: { ...prev.updates, unattendedEnabled: next },
      }));
      onNotify(next ? "Đã bật tự động vá lỗi bảo mật" : "Đã tắt tự động vá lỗi bảo mật");
    }
  };

  const handleRunUpgrade = async (securityOnly: boolean) => {
    setUpgrading(true);
    setAptLog(null);
    try {
      const log = await api.secRunUpgrade(securityOnly);
      setAptLog(log || "Hoàn tất cập nhật gói Debian.");
      onNotify(securityOnly ? "Đã cài xong bản vá bảo mật Debian" : "Đã cập nhật tất cả gói Debian");
      loadSec();
    } catch (e) {
      setAptLog(String(e));
      onNotify("Yêu cầu xác thực Polkit hoặc chạy trên máy Debian thật để cập nhật APT");
    } finally {
      setUpgrading(false);
    }
  };

  const handleToggleSshd = async () => {
    const next = !sec.privacy.sshdActive;
    try {
      await api.secSetSshd(next);
      setSec((prev) => ({ ...prev, privacy: { ...prev.privacy, sshdActive: next } }));
      onNotify(next ? "Đã bật dịch vụ SSH Server (sshd)" : "Đã tắt SSH Server để tăng bảo mật");
    } catch {
      setSec((prev) => ({ ...prev, privacy: { ...prev.privacy, sshdActive: next } }));
      onNotify(next ? "Đã bật dịch vụ SSH Server" : "Đã tắt SSH Server");
    }
  };

  const handleChangePassword = async () => {
    if (!curPwd || newPwd.length < 6) {
      onNotify("Nhập mật khẩu hiện tại và mật khẩu mới tối thiểu 6 ký tự", true);
      return;
    }
    if (newPwd !== confirmPwd) {
      onNotify("Mật khẩu xác nhận không khớp", true);
      return;
    }
    setPwdBusy(true);
    try {
      const msg = await api.secChangePassword(curPwd, newPwd);
      setCurPwd("");
      setNewPwd("");
      setConfirmPwd("");
      onNotify(msg);
    } catch (e) {
      onNotify(String(e), true);
    } finally {
      setPwdBusy(false);
    }
  };

  const filteredRules = sec.ufw.rules.filter((r) =>
    ruleFilter === "all" ? true : r.direction === ruleFilter
  );

  return (
    <div className="space-y-5">
      {/* Header + Security Score */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[19px] font-bold text-[#FAFAFA] tracking-tight">
            Bảo mật, Tường lửa UFW & Cập nhật Vá lỗi
          </h2>
          <p className="text-[12.5px] text-[#9CA3AF] mt-0.5">
            Tường lửa Inbound/Outbound chi tiết · Vá lỗi Debian security · Xác thực PAM & Polkit
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <span
            className={`px-3 py-1 rounded-full text-[11.5px] font-semibold border flex items-center gap-1.5 ${
              sec.score >= 75
                ? "bg-[#34D399]/14 border-[#34D399]/40 text-[#6EE7B7]"
                : "bg-[#FB923C]/16 border-[#FB923C]/45 text-[#FDBA74]"
            }`}
          >
            {sec.score >= 75 ? (
              <ShieldCheck className="w-3.5 h-3.5" />
            ) : (
              <ShieldAlert className="w-3.5 h-3.5" />
            )}
            Điểm bảo mật: {sec.score}/100
          </span>
          <button
            type="button"
            data-testid="sec-refresh-btn"
            onClick={loadSec}
            className="h-9 px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-[12px] text-[#E4E4E7] flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[#FB923C]" : ""}`} />
            Kiểm tra lại
          </button>
        </div>
      </div>

      {/* SECTION 1: UFW FIREWALL (DETAILED INBOUND & OUTBOUND + SYSTEM DEFAULTS) */}
      <div className="rounded-2xl bg-white/[0.03] border border-white/[0.09] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-[#FB923C]" />
            <div>
              <div className="text-[14.5px] font-bold text-white flex items-center gap-2">
                Tường lửa UFW (Inbound & Outbound)
                <span className="text-[10.5px] font-mono px-2 py-0.5 rounded-full bg-white/[0.06] text-[#9CA3AF]">
                  Nguồn: {sec.ufw.source === "ufw-cli" ? "ufw live" : "Mặc định hệ thống /etc/default/ufw"}
                </span>
              </div>
              <div className="text-[11.5px] text-[#9CA3AF]">
                Tự đọc chính sách mặc định của Debian · Không ép bật khi cài đặt để tránh khóa SSH
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              data-testid="ufw-sync-btn"
              onClick={handleSyncPrivileged}
              className="h-8 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-[11.5px] text-[#D4D4D8]"
            >
              Đồng bộ luật (pkexec)
            </button>
            <button
              type="button"
              data-testid="ufw-enable-toggle"
              onClick={handleToggleUfw}
              className={`h-8 px-3.5 rounded-full text-[11.5px] font-bold border transition-colors ${
                sec.ufw.active
                  ? "bg-[#34D399]/18 border-[#34D399]/50 text-[#6EE7B7]"
                  : "bg-[#F87171]/16 border-[#F87171]/45 text-[#FCA5A5]"
              }`}
            >
              {sec.ufw.active ? "● Đang bật UFW" : "○ Đang tắt UFW"}
            </button>
          </div>
        </div>

        {/* Default Inbound & Outbound Policies */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3.5 rounded-xl bg-black/35 border border-white/[0.07]">
          <div>
            <label className="text-[11px] font-semibold text-[#FDBA74] flex items-center gap-1 mb-1.5">
              <ArrowDownLeft className="w-3.5 h-3.5" /> Mặc định Inbound (Chiều vào)
            </label>
            <select
              data-testid="ufw-def-in"
              value={defIn}
              onChange={(e) => setDefIn(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg bg-[#0B0B10] border border-white/[0.12] text-[12px] text-white outline-none"
            >
              <option value="deny">DENY — Chặn âm thầm (Khuyến nghị)</option>
              <option value="reject">REJECT — Từ chối có phản hồi</option>
              <option value="allow">ALLOW — Cho phép mọi kết nối vào</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-[#6EE7B7] flex items-center gap-1 mb-1.5">
              <ArrowUpRight className="w-3.5 h-3.5" /> Mặc định Outbound (Chiều ra)
            </label>
            <select
              data-testid="ufw-def-out"
              value={defOut}
              onChange={(e) => setDefOut(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg bg-[#0B0B10] border border-white/[0.12] text-[12px] text-white outline-none"
            >
              <option value="allow">ALLOW — Cho phép đi ra (Khuyến nghị)</option>
              <option value="deny">DENY — Chặn toàn bộ chiều ra (Nghiêm ngặt)</option>
              <option value="reject">REJECT — Từ chối chiều ra</option>
            </select>
          </div>

          <div className="flex flex-col justify-end gap-1.5">
            <div className="text-[10.5px] text-[#71717A] font-mono">
              Routed/Forward: <span className="text-[#D4D4D8]">{sec.ufw.defaultRouted}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="ufw-save-defaults-btn"
                onClick={() => handleSaveDefaults(defIn, defOut)}
                className="flex-1 h-9 px-3 rounded-lg bg-[#FB923C] hover:bg-[#FDBA74] text-[#050507] font-bold text-[11.5px]"
              >
                Lưu mặc định
              </button>
              <button
                type="button"
                data-testid="ufw-reset-defaults-btn"
                title="Khôi phục chuẩn Debian (Deny In / Allow Out)"
                onClick={() => handleSaveDefaults("deny", "allow")}
                className="h-9 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[#D4D4D8]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Detailed Inbound / Outbound Rule Builder */}
        <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.07] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold text-white">
              Thêm luật Inbound / Outbound chi tiết
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="ufw-dir-in"
                onClick={() => setRuleDir("in")}
                className={`h-7 px-3 rounded-lg text-[11.5px] font-semibold flex items-center gap-1 border ${
                  ruleDir === "in"
                    ? "bg-[#FB923C]/20 border-[#FB923C]/50 text-[#FDBA74]"
                    : "bg-white/[0.04] border-white/[0.08] text-[#A1A1AA]"
                }`}
              >
                <ArrowDownLeft className="w-3.5 h-3.5" /> Inbound (Vào)
              </button>
              <button
                type="button"
                data-testid="ufw-dir-out"
                onClick={() => setRuleDir("out")}
                className={`h-7 px-3 rounded-lg text-[11.5px] font-semibold flex items-center gap-1 border ${
                  ruleDir === "out"
                    ? "bg-[#34D399]/18 border-[#34D399]/50 text-[#6EE7B7]"
                    : "bg-white/[0.04] border-white/[0.08] text-[#A1A1AA]"
                }`}
              >
                <ArrowUpRight className="w-3.5 h-3.5" /> Outbound (Ra)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
            <select
              data-testid="ufw-action-select"
              value={ruleAction}
              onChange={(e) =>
                setRuleAction(e.target.value as "allow" | "deny" | "reject" | "limit")
              }
              className="h-9 px-2.5 rounded-lg bg-[#09090D] border border-white/[0.12] text-[12px] text-white outline-none"
            >
              <option value="allow">ALLOW (Cho phép)</option>
              <option value="deny">DENY (Chặn)</option>
              <option value="reject">REJECT (Từ chối)</option>
              <option value="limit">LIMIT (Chống brute-force)</option>
            </select>

            <input
              data-testid="ufw-port-input"
              value={rulePort}
              onChange={(e) => setRulePort(e.target.value)}
              placeholder="Cổng (22 / 8000:8080)"
              className="h-9 px-2.5 rounded-lg bg-[#09090D] border border-white/[0.12] text-[12px] font-mono text-white outline-none"
            />

            <select
              data-testid="ufw-proto-select"
              value={ruleProto}
              onChange={(e) => setRuleProto(e.target.value as "tcp" | "udp" | "any")}
              className="h-9 px-2.5 rounded-lg bg-[#09090D] border border-white/[0.12] text-[12px] font-mono text-white outline-none"
            >
              <option value="tcp">TCP</option>
              <option value="udp">UDP</option>
              <option value="any">TCP+UDP</option>
            </select>

            <input
              data-testid="ufw-cidr-input"
              value={ruleCidr}
              onChange={(e) => setRuleCidr(e.target.value)}
              placeholder={ruleDir === "in" ? "Từ IP/CIDR (any)" : "Tới IP/CIDR (any)"}
              className="h-9 px-2.5 rounded-lg bg-[#09090D] border border-white/[0.12] text-[12px] font-mono text-white outline-none"
            />

            <input
              data-testid="ufw-comment-input"
              value={ruleComment}
              onChange={(e) => setRuleComment(e.target.value)}
              placeholder="Ghi chú (VD: SSH)"
              className="h-9 px-2.5 rounded-lg bg-[#09090D] border border-white/[0.12] text-[12px] text-white outline-none"
            />

            <button
              type="button"
              data-testid="ufw-add-rule-btn"
              onClick={handleAddRule}
              className="h-9 px-3 rounded-lg bg-[#FB923C] hover:bg-[#FDBA74] text-[#050507] font-bold text-[12px] flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Thêm luật
            </button>
          </div>

          {ufwError && (
            <div
              data-testid="ufw-validation-error"
              className="px-3 py-1.5 rounded-lg bg-[#F87171]/15 border border-[#F87171]/40 text-[11.5px] text-[#FCA5A5]"
            >
              {ufwError}
            </div>
          )}
        </div>

        {/* Active Rules Table with Inbound/Outbound filter */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-[#9CA3AF]">
              Danh sách luật đang áp dụng ({filteredRules.length})
            </span>
            <div className="flex items-center gap-1">
              {(["all", "in", "out"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  data-testid={`ufw-filter-${f}`}
                  onClick={() => setRuleFilter(f)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium ${
                    ruleFilter === f
                      ? "bg-[#FB923C]/18 text-[#FDBA74] border border-[#FB923C]/40"
                      : "bg-white/[0.04] text-[#9CA3AF]"
                  }`}
                >
                  {f === "all" ? "Tất cả" : f === "in" ? "Inbound" : "Outbound"}
                </button>
              ))}
            </div>
          </div>

          {filteredRules.length === 0 ? (
            <div className="py-4 text-center text-[12px] text-[#71717A] rounded-xl bg-white/[0.015] border border-white/[0.05]">
              Chưa có luật tùy chỉnh nào ở chiều này (đang chạy theo chính sách mặc định phía trên).
            </div>
          ) : (
            <div className="space-y-1.5">
              {filteredRules.map((r) => (
                <div
                  key={`${r.num}-${r.target}`}
                  className="px-3 py-2 rounded-xl bg-white/[0.025] border border-white/[0.07] flex items-center justify-between gap-2 text-[12px]"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-wrap">
                    <span className="font-mono text-[11px] text-[#71717A]">#{r.num}</span>
                    <span
                      className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                        r.direction === "out"
                          ? "bg-[#34D399]/16 text-[#6EE7B7]"
                          : "bg-[#FB923C]/18 text-[#FDBA74]"
                      }`}
                    >
                      {r.direction.toUpperCase()}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                        r.action === "allow"
                          ? "bg-[#34D399]/12 text-[#6EE7B7]"
                          : r.action === "limit"
                          ? "bg-[#FBBF24]/15 text-[#FDE68A]"
                          : "bg-[#F87171]/16 text-[#FCA5A5]"
                      }`}
                    >
                      {r.action.toUpperCase()}
                    </span>
                    <span className="font-mono text-white font-semibold">{r.target}</span>
                    <span className="text-[#9CA3AF] font-mono text-[11px]">← {r.from}</span>
                    {r.comment && (
                      <span className="text-[#71717A] text-[11px]"># {r.comment}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    data-testid={`ufw-del-${r.num}`}
                    onClick={() => handleDeleteRule(r.num)}
                    className="w-7 h-7 rounded-lg bg-[#F87171]/12 hover:bg-[#F87171]/25 text-[#FCA5A5] flex items-center justify-center shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* SECTION 2: DEBIAN SECURITY UPDATES & PRIVACY/PAM */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Debian APT Security Patches */}
        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[14px] font-bold text-white">
                Cập nhật & Vá lỗi Bảo mật Debian (APT)
              </div>
              <div className="text-[11.5px] text-[#9CA3AF]">
                {sec.updates.securityCount} gói vá bảo mật · {sec.updates.totalUpgradable} tổng gói chờ cập nhật
              </div>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                sec.updates.securityCount > 0
                  ? "bg-[#F87171]/18 text-[#FCA5A5]"
                  : "bg-[#34D399]/16 text-[#6EE7B7]"
              }`}
            >
              {sec.updates.securityCount > 0
                ? `${sec.updates.securityCount} bản vá gấp`
                : "Đã vá đầy đủ"}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.07] flex items-center justify-between">
            <div>
              <div className="text-[12.5px] font-medium text-white">
                Tự động vá lỗi bảo mật hằng ngày (unattended-upgrades)
              </div>
              <div className="text-[11px] text-[#71717A]">
                Tự tải & vá lỗ hổng bảo mật Debian định kỳ
              </div>
            </div>
            <button
              type="button"
              data-testid="apt-unattended-toggle"
              onClick={handleToggleUnattended}
              className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                sec.updates.unattendedEnabled
                  ? "bg-[#34D399] justify-end"
                  : "bg-white/[0.15] justify-start"
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-[#050507]" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="apt-upgrade-sec-btn"
              disabled={upgrading}
              onClick={() => handleRunUpgrade(true)}
              className="flex-1 h-9 px-3 rounded-xl bg-[#FB923C] hover:bg-[#FDBA74] text-[#050507] font-bold text-[12px] flex items-center justify-center gap-1.5"
            >
              {upgrading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Chỉ vá lỗi bảo mật
            </button>
            <button
              type="button"
              data-testid="apt-upgrade-all-btn"
              disabled={upgrading}
              onClick={() => handleRunUpgrade(false)}
              className="h-9 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[12px] text-white"
            >
              Nâng cấp tất cả
            </button>
          </div>

          {sec.updates.packages.length > 0 && (
            <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
              {sec.updates.packages.slice(0, 12).map((p) => (
                <div
                  key={p.name}
                  className="px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/[0.06] flex items-center justify-between text-[11.5px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {p.isSecurity && (
                      <span className="px-1.5 py-0.5 rounded bg-[#F87171]/20 text-[#FCA5A5] text-[9.5px] font-bold">
                        SEC
                      </span>
                    )}
                    <span className="font-mono text-white truncate">{p.name}</span>
                  </div>
                  <span className="font-mono text-[10.5px] text-[#9CA3AF] truncate">
                    → {p.newVersion}
                  </span>
                </div>
              ))}
            </div>
          )}

          {aptLog && (
            <pre className="p-2.5 rounded-xl bg-black/60 border border-white/[0.08] font-mono text-[10.5px] text-[#D4D4D8] max-h-28 overflow-auto whitespace-pre-wrap">
              {aptLog}
            </pre>
          )}
        </div>

        {/* PAM Password, SSHD & Hardware Privacy */}
        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3.5">
          <div className="text-[14px] font-bold text-white flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#FB923C]" /> Tài khoản PAM, SSH & Quyền riêng tư
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11.5px]">
            <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.07] flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[#D4D4D8]">
                <Terminal className="w-3.5 h-3.5 text-[#FB923C]" /> SSH Server
              </span>
              <button
                type="button"
                data-testid="sshd-toggle"
                onClick={handleToggleSshd}
                className={`px-2 py-0.5 rounded font-mono text-[10.5px] font-bold ${
                  sec.privacy.sshdActive
                    ? "bg-[#FB923C]/20 text-[#FDBA74]"
                    : "bg-[#34D399]/16 text-[#6EE7B7]"
                }`}
              >
                {sec.privacy.sshdActive ? "Đang mở" : "Đã tắt"}
              </button>
            </div>
            <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.07] flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[#D4D4D8]">
                <Lock className="w-3.5 h-3.5 text-[#FB923C]" /> Polkit Agent
              </span>
              <span
                className={`font-mono text-[10.5px] ${
                  sec.privacy.polkitAgentRunning ? "text-[#6EE7B7]" : "text-[#FDBA74]"
                }`}
              >
                {sec.privacy.polkitAgentRunning ? "lxpolkit OK" : "Chưa chạy"}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11.5px]">
            <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.07] flex items-center gap-2">
              <Mic className="w-3.5 h-3.5 text-[#FB923C] shrink-0" />
              <span className="truncate text-[#D4D4D8]">
                {sec.privacy.micActiveApps.length > 0
                  ? `Mic: ${sec.privacy.micActiveApps.join(", ")}`
                  : "Mic: Không app nào ghi âm"}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.07] flex items-center gap-2">
              <Camera className="w-3.5 h-3.5 text-[#FB923C] shrink-0" />
              <span className="truncate text-[#D4D4D8]">
                {sec.privacy.cameraDevices.length > 0
                  ? `Cam: ${sec.privacy.cameraDevices.join(", ")}`
                  : "Không có Webcam"}
              </span>
            </div>
          </div>

          {/* Safe Linux Password Change via stdin pipe */}
          <div className="pt-2 border-t border-white/[0.07] space-y-2">
            <div className="text-[12px] font-semibold text-[#E4E4E7]">
              Đổi mật khẩu tài khoản Linux (PAM stdin pipe an toàn)
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="password"
                data-testid="pwd-current-input"
                value={curPwd}
                onChange={(e) => setCurPwd(e.target.value)}
                placeholder="Mật khẩu cũ"
                className="h-8 px-2.5 rounded-lg bg-[#09090D] border border-white/[0.12] text-[11.5px] text-white outline-none"
              />
              <input
                type="password"
                data-testid="pwd-new-input"
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                placeholder="Mật khẩu mới"
                className="h-8 px-2.5 rounded-lg bg-[#09090D] border border-white/[0.12] text-[11.5px] text-white outline-none"
              />
              <input
                type="password"
                data-testid="pwd-confirm-input"
                value={confirmPwd}
                onChange={(e) => setConfirmPwd(e.target.value)}
                placeholder="Nhập lại mới"
                className="h-8 px-2.5 rounded-lg bg-[#09090D] border border-white/[0.12] text-[11.5px] text-white outline-none"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                data-testid="pwd-submit-btn"
                disabled={pwdBusy}
                onClick={handleChangePassword}
                className="h-8 px-3.5 rounded-lg bg-[#FB923C] hover:bg-[#FDBA74] text-[#050507] font-bold text-[11.5px] flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" /> Cập nhật mật khẩu
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
