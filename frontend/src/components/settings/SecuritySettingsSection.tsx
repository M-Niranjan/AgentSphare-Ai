"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Laptop,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
} from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/providers/AppProviders";
import { evaluatePasswordStrength } from "@/lib/theme-utils";
import { base64UrlToBuffer, bufferToBase64Url, isWebAuthnSupported } from "@/lib/webauthn-client";
import type { LoginEventItem, PasskeyItem, SessionItem } from "@/types/api";

export function SecuritySettingsSection() {
  const { user, refreshUser, logout } = useAuth();
  const qc = useQueryClient();

  // Password Change state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);

  // TOTP MFA state
  const [mfaQrUrl, setMfaQrUrl] = useState<string | null>(null);
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disableModalOpen, setDisableModalOpen] = useState(false);
  const [disableAuthInput, setDisableAuthInput] = useState("");

  // Passkeys state
  const [passkeySupported, setPasskeySupported] = useState(false);
  const [passkeyName, setPasskeyName] = useState("Workstation Biometric Key");

  // Recovery Email state
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [recoveryPw, setRecoveryPw] = useState("");

  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    setPasskeySupported(isWebAuthnSupported());
  }, []);

  useEffect(() => {
    if (user?.recovery_email) setRecoveryEmail(user.recovery_email);
  }, [user?.recovery_email]);

  const strength = useMemo(() => evaluatePasswordStrength(newPassword), [newPassword]);
  const passwordsMatch = Boolean(newPassword && confirmPassword && newPassword === confirmPassword);

  const { data: sessions = [], refetch: refetchSessions } = useQuery({
    queryKey: ["auth", "sessions"],
    queryFn: () => apiFetch<SessionItem[]>("/auth/sessions"),
    enabled: Boolean(user),
  });

  const { data: passkeys = [], refetch: refetchPasskeys } = useQuery({
    queryKey: ["auth", "passkeys"],
    queryFn: () => apiFetch<PasskeyItem[]>("/auth/passkeys"),
    enabled: Boolean(user),
  });

  const { data: loginHistory = [] } = useQuery({
    queryKey: ["auth", "login-history"],
    queryFn: () => apiFetch<LoginEventItem[]>("/auth/login-history"),
    enabled: Boolean(user),
  });

  const pwMutation = useMutation({
    mutationFn: () => {
      if (!passwordsMatch) throw new Error("New password and confirmation do not match.");
      return apiFetch("/auth/password", {
        method: "POST",
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      });
    },
    onSuccess: () => {
      setMsg({ type: "ok", text: "Password updated securely." });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    },
    onError: (err: Error) => setMsg({ type: "err", text: err.message }),
  });

  const setupMfaMutation = useMutation({
    mutationFn: () => apiFetch<{ secret: string; otpauth_uri: string }>("/auth/mfa/setup", { method: "POST" }),
    onSuccess: async (res) => {
      setMfaSecret(res.secret);
      setRecoveryCodes(null);
      setMfaCode("");
      const QRCode = await import("qrcode");
      const url = await QRCode.toDataURL(res.otpauth_uri, { width: 180, margin: 1 });
      setMfaQrUrl(url);
      setMsg(null);
    },
    onError: (err: Error) => setMsg({ type: "err", text: err.message }),
  });

  const enableMfaMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ totp_enabled: boolean; recovery_codes: string[] }>("/auth/mfa/enable", {
        method: "POST",
        body: JSON.stringify({ code: mfaCode }),
      }),
    onSuccess: async (res) => {
      setRecoveryCodes(res.recovery_codes);
      setMfaQrUrl(null);
      setMfaSecret(null);
      setMfaCode("");
      await refreshUser();
      setMsg({ type: "ok", text: "Two-factor authentication verified and enabled. Save your recovery codes!" });
    },
    onError: (err: Error) => setMsg({ type: "err", text: err.message }),
  });

  const disableMfaMutation = useMutation({
    mutationFn: () =>
      apiFetch("/auth/mfa/disable", {
        method: "POST",
        body: JSON.stringify(
          user?.has_local_password ? { current_password: disableAuthInput } : { code: disableAuthInput }
        ),
      }),
    onSuccess: async () => {
      setDisableModalOpen(false);
      setDisableAuthInput("");
      setRecoveryCodes(null);
      await refreshUser();
      setMsg({ type: "ok", text: "Two-factor authentication disabled." });
    },
    onError: (err: Error) => setMsg({ type: "err", text: err.message }),
  });

  const registerPasskeyMutation = useMutation({
    mutationFn: async () => {
      const opts = await apiFetch<{
        challenge_token: string;
        publicKey: {
          challenge: string;
          rp: { name: string; id: string };
          user: { id: string; name: string; displayName: string };
          pubKeyCredParams: PublicKeyCredentialParameters[];
          authenticatorSelection?: AuthenticatorSelectionCriteria;
          timeout: number;
          attestation: AttestationConveyancePreference;
          excludeCredentials?: { type: "public-key"; id: string }[];
        };
      }>("/auth/passkeys/register/options", {
        method: "POST",
        body: JSON.stringify({ name: passkeyName.trim() || "Device Passkey" }),
      });

      const cred = (await navigator.credentials.create({
        publicKey: {
          ...opts.publicKey,
          challenge: base64UrlToBuffer(opts.publicKey.challenge),
          user: {
            ...opts.publicKey.user,
            id: new TextEncoder().encode(opts.publicKey.user.id),
          },
          excludeCredentials: (opts.publicKey.excludeCredentials || []).map((c) => ({
            type: "public-key",
            id: base64UrlToBuffer(c.id),
          })),
        },
      })) as PublicKeyCredential | null;

      if (!cred) throw new Error("Passkey creation was cancelled by browser or device.");
      const attResp = cred.response as AuthenticatorAttestationResponse;
      return apiFetch("/auth/passkeys/register/verify", {
        method: "POST",
        body: JSON.stringify({
          challenge_token: opts.challenge_token,
          name: passkeyName.trim() || "Device Passkey",
          client_data_json: bufferToBase64Url(attResp.clientDataJSON),
          attestation_object: bufferToBase64Url(attResp.attestationObject),
          transports: typeof attResp.getTransports === "function" ? attResp.getTransports() : [],
        }),
      });
    },
    onSuccess: async () => {
      await refetchPasskeys();
      setMsg({ type: "ok", text: "Passkey registered and verified cryptographically." });
    },
    onError: (err: Error) => setMsg({ type: "err", text: err.message }),
  });

  const removePasskeyMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/auth/passkeys/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void refetchPasskeys();
      setMsg({ type: "ok", text: "Passkey removed." });
    },
    onError: (err: Error) => setMsg({ type: "err", text: err.message }),
  });

  const revokeSessionMutation = useMutation({
    mutationFn: (id: string) => apiFetch<{ revoked_current: boolean }>(`/auth/sessions/${id}`, { method: "DELETE" }),
    onSuccess: (res) => {
      if (res.revoked_current) {
        logout();
        return;
      }
      void refetchSessions();
      setMsg({ type: "ok", text: "Session revoked." });
    },
    onError: (err: Error) => setMsg({ type: "err", text: err.message }),
  });

  const revokeOthersMutation = useMutation({
    mutationFn: () => apiFetch<{ revoked_count: number }>("/auth/sessions/revoke-others", { method: "POST" }),
    onSuccess: (res) => {
      void refetchSessions();
      setMsg({ type: "ok", text: `Signed out ${res.revoked_count} other active session(s).` });
    },
  });

  const revokeAllMutation = useMutation({
    mutationFn: () => apiFetch<{ revoked_count: number }>("/auth/sessions/revoke-all", { method: "POST" }),
    onSuccess: () => {
      qc.clear();
      logout();
    },
  });

  const recoveryMutation = useMutation({
    mutationFn: () =>
      apiFetch("/auth/recovery", {
        method: "PUT",
        body: JSON.stringify({ recovery_email: recoveryEmail.trim(), current_password: recoveryPw || null }),
      }),
    onSuccess: async () => {
      setRecoveryPw("");
      await refreshUser();
      setMsg({ type: "ok", text: "Backup recovery email saved." });
    },
    onError: (err: Error) => setMsg({ type: "err", text: err.message }),
  });

  function downloadRecoveryCodes() {
    if (!recoveryCodes) return;
    const blob = new Blob(
      [`AgentSphere AI — Single-Use 2FA Recovery Codes (${user?.email})\n\n${recoveryCodes.join("\n")}\n`],
      { type: "text/plain" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "agentsphere-recovery-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5 text-xs">
      {msg && (
        <div
          role="status"
          className={`rounded-xl border px-3.5 py-2.5 font-medium ${
            msg.type === "ok" ? "nexus-badge-success" : "nexus-badge-error"
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* 1. Change Password */}
      <div className="neural-surface p-5 space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[var(--accent-primary)]" />
            <div>
              <h2 className="font-display text-sm font-semibold">Password Security</h2>
              <p className="text-[11px] text-[var(--text-muted)]">Signed in as {user?.email}</p>
            </div>
          </div>
        </div>

        {!user?.has_local_password ? (
          <div className="rounded-xl border bg-[var(--bg-surface-alt)] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 max-w-lg">
              <div className="font-medium text-[var(--text-primary)]">
                External Identity Provider Active (Google / Firebase SSO)
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                Your account uses external Google/Firebase credentials with no local password stored on AgentSphere. Manage your password and Google login security directly with Google.
              </p>
            </div>
            <a
              href="https://myaccount.google.com/security"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-secondary)] px-3.5 py-2 font-medium hover:border-[var(--accent-primary)]"
            >
              Google Account Security
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              pwMutation.mutate();
            }}
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="relative">
                <label className="block font-medium mb-1">Current Password</label>
                <input
                  type={showPasswords ? "text" : "password"}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 pr-9 outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">New Password</label>
                <input
                  type={showPasswords ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
              <div className="relative">
                <label className="block font-medium mb-1">Confirm New Password</label>
                <input
                  type={showPasswords ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 pr-9 outline-none focus:border-[var(--accent-primary)]"
                />
                <button
                  type="button"
                  aria-label={showPasswords ? "Hide passwords" : "Show passwords"}
                  onClick={() => setShowPasswords((s) => !s)}
                  className="absolute right-2.5 top-[27px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {newPassword.length > 0 && (
              <div className="rounded-xl border bg-[var(--bg-surface-alt)] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium">Password Strength: {strength.label}</span>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4].map((bar) => (
                      <span
                        key={bar}
                        className={`h-1.5 w-8 rounded-full ${
                          strength.score >= bar
                            ? strength.score >= 4
                              ? "bg-[var(--status-success)]"
                              : strength.score >= 2
                              ? "bg-[var(--status-warning)]"
                              : "bg-[var(--status-error)]"
                            : "bg-[var(--border-subtle)]"
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap gap-3 text-[11px] text-[var(--text-secondary)]">
                  <ReqItem ok={strength.checks.minLength} label="8+ characters" />
                  <ReqItem ok={strength.checks.uppercase} label="Uppercase letter" />
                  <ReqItem ok={strength.checks.lowercase} label="Lowercase letter" />
                  <ReqItem ok={strength.checks.number} label="Number" />
                  <ReqItem ok={strength.checks.symbol} label="Special character" />
                  <ReqItem ok={passwordsMatch} label="Matches confirmation" />
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!currentPassword || !strength.checks.minLength || !passwordsMatch || pwMutation.isPending}
                className="nexus-btn-primary rounded-xl px-4 py-2 font-medium disabled:opacity-50"
              >
                {pwMutation.isPending ? "Updating..." : "Update Password"}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* 2. Two-Factor Authentication (RFC 6238 TOTP) */}
      <div className="neural-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[var(--accent-primary)]" />
            <div>
              <h3 className="font-display text-sm font-semibold">Two-Factor Authentication (Authenticator App TOTP)</h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Add RFC 6238 6-digit verification codes &amp; single-use recovery codes on sign-in.
              </p>
            </div>
          </div>
          {user?.totp_enabled ? (
            <span className="nexus-badge-success rounded-full px-2.5 py-0.5 text-[11px] font-medium">
              MFA Active · {user.recovery_codes_remaining ?? 0} recovery codes left
            </span>
          ) : (
            <span className="rounded-full border bg-[var(--bg-surface-alt)] px-2.5 py-0.5 text-[11px] text-[var(--text-muted)]">
              Not Enabled
            </span>
          )}
        </div>

        {!user?.totp_enabled && !mfaQrUrl && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[var(--text-secondary)]">
              Supported authenticators: Google Authenticator, Microsoft Authenticator, 1Password, Authy.
            </p>
            <button
              type="button"
              onClick={() => setupMfaMutation.mutate()}
              disabled={setupMfaMutation.isPending}
              className="nexus-btn-primary rounded-xl px-4 py-2 font-medium"
            >
              {setupMfaMutation.isPending ? "Generating Key..." : "Enable MFA"}
            </button>
          </div>
        )}

        {mfaQrUrl && mfaSecret && (
          <div className="rounded-xl border bg-[var(--bg-surface-alt)] p-4 grid grid-cols-1 sm:grid-cols-[190px_minmax(0,1fr)] gap-4 items-center">
            <img src={mfaQrUrl} alt="Scan TOTP QR Code" className="rounded-xl border bg-white p-2 mx-auto" />
            <div className="space-y-3">
              <div className="font-medium">1. Scan QR Code or copy setup key manually:</div>
              <div className="flex items-center gap-2">
                <code className="rounded-lg border bg-[var(--bg-input)] px-2.5 py-1.5 font-mono text-[11px] break-all">
                  {mfaSecret}
                </code>
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(mfaSecret)}
                  className="rounded-lg border bg-[var(--bg-secondary)] p-1.5 hover:bg-[var(--bg-hover)]"
                  title="Copy secret key"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="font-medium">2. Enter 6-digit verification code from app:</div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="123456"
                  className="w-36 rounded-xl border bg-[var(--bg-input)] px-3 py-2 font-mono text-sm tracking-widest outline-none"
                />
                <button
                  type="button"
                  disabled={mfaCode.length !== 6 || enableMfaMutation.isPending}
                  onClick={() => enableMfaMutation.mutate()}
                  className="nexus-btn-primary rounded-xl px-4 py-2 font-medium"
                >
                  {enableMfaMutation.isPending ? "Verifying..." : "Verify & Activate MFA"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMfaQrUrl(null);
                    setMfaSecret(null);
                  }}
                  className="rounded-xl border bg-[var(--bg-secondary)] px-3 py-2"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {recoveryCodes && (
          <div className="rounded-xl border border-[var(--status-warning)]/40 bg-[var(--status-warning-bg)] p-4 space-y-2.5">
            <div className="font-semibold text-[var(--status-warning)]">
              Save Your Single-Use Recovery Codes Now
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Each code works once if you lose your authenticator app. Store them securely; they are hashed server-side and cannot be viewed again.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
              {recoveryCodes.map((c) => (
                <div key={c} className="rounded-lg border bg-[var(--bg-secondary)] px-2.5 py-1.5 text-center">
                  {c}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={downloadRecoveryCodes}
              className="inline-flex items-center gap-1.5 rounded-lg border bg-[var(--bg-secondary)] px-3 py-1.5 font-medium"
            >
              <Download className="h-3.5 w-3.5" />
              Download Recovery Codes (.txt)
            </button>
          </div>
        )}

        {user?.totp_enabled && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setDisableModalOpen(true)}
              className="rounded-xl border border-[var(--status-error)]/40 bg-[var(--status-error-bg)] px-3.5 py-2 font-medium text-[var(--status-error)]"
            >
              Disable MFA
            </button>
          </div>
        )}
      </div>

      {/* 3. Passkeys & Device Biometrics (WebAuthn) */}
      <div className="neural-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <div className="flex items-center gap-2">
            <Fingerprint className="h-4 w-4 text-[var(--accent-primary)]" />
            <div>
              <h3 className="font-display text-sm font-semibold">Passkeys &amp; Biometric Sign-In (WebAuthn)</h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Device-verified Touch ID, Face ID, Windows Hello, or hardware security keys. No biometric images are stored.
              </p>
            </div>
          </div>
        </div>

        {!passkeySupported ? (
          <p className="rounded-xl border bg-[var(--bg-surface-alt)] p-3 text-[var(--status-warning)]">
            WebAuthn / Passkeys are unavailable in this browser or non-HTTPS origin.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={passkeyName}
                onChange={(e) => setPasskeyName(e.target.value)}
                placeholder="Passkey name (e.g. MacBook Touch ID)"
                className="flex-1 min-w-[200px] rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none"
              />
              <button
                type="button"
                disabled={registerPasskeyMutation.isPending}
                onClick={() => registerPasskeyMutation.mutate()}
                className="nexus-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-medium"
              >
                <KeyRound className="h-3.5 w-3.5" />
                {registerPasskeyMutation.isPending ? "Prompting Device..." : "Register Passkey"}
              </button>
            </div>

            {passkeys.length === 0 ? (
              <p className="text-[11px] text-[var(--text-muted)]">No passkeys registered yet.</p>
            ) : (
              <div className="space-y-2">
                {passkeys.map((pk) => (
                  <div key={pk.id} className="flex items-center justify-between rounded-xl border bg-[var(--bg-surface-alt)] p-3">
                    <div>
                      <div className="font-medium">{pk.name}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        Added {new Date(pk.created_at).toLocaleDateString()} · Last used{" "}
                        {pk.last_used_at ? new Date(pk.last_used_at).toLocaleDateString() : "Never"}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removePasskeyMutation.mutate(pk.id)}
                      className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[var(--status-error)] hover:bg-[var(--status-error-bg)]"
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 4. Active Sessions */}
      <div className="neural-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <div>
            <h3 className="font-display text-sm font-semibold">Active Sessions</h3>
            <p className="text-[11px] text-[var(--text-muted)]">Real authenticated sessions backed by revocable JWT IDs.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => revokeOthersMutation.mutate()}
              className="rounded-xl border bg-[var(--bg-surface-alt)] px-3 py-1.5 font-medium hover:bg-[var(--bg-hover)]"
            >
              Sign Out Other Devices
            </button>
            <button
              type="button"
              onClick={() => revokeAllMutation.mutate()}
              className="rounded-xl border border-[var(--status-error)]/40 bg-[var(--status-error-bg)] px-3 py-1.5 font-medium text-[var(--status-error)]"
            >
              Sign Out All Devices
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {sessions.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-[var(--bg-surface-alt)] p-3">
              <div className="flex items-center gap-3">
                {s.device_type === "mobile" ? (
                  <Smartphone className="h-4 w-4 text-[var(--text-secondary)]" />
                ) : (
                  <Laptop className="h-4 w-4 text-[var(--text-secondary)]" />
                )}
                <div>
                  <div className="flex items-center gap-2 font-medium">
                    <span>
                      {s.browser} on {s.os}
                    </span>
                    {s.is_current && (
                      <span className="nexus-badge-success rounded-full px-2 py-0.5 text-[10px]">Current Session</span>
                    )}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    Last active {new Date(s.last_active_at).toLocaleString()}
                    {s.ip_prefix ? ` · IP ${s.ip_prefix}` : ""}
                  </div>
                </div>
              </div>
              {!s.is_current && (
                <button
                  type="button"
                  onClick={() => revokeSessionMutation.mutate(s.id)}
                  className="rounded-lg border px-2.5 py-1 text-[var(--status-error)] hover:bg-[var(--status-error-bg)]"
                >
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* 5. Login History */}
      <div className="neural-surface p-5 space-y-3">
        <h3 className="font-display text-sm font-semibold border-b pb-2.5">Recent Login Activity</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11px]">
            <thead className="text-[var(--text-muted)] border-b">
              <tr>
                <th className="py-2 pr-3 font-medium">Date &amp; Time</th>
                <th className="py-2 pr-3 font-medium">Device &amp; Browser</th>
                <th className="py-2 pr-3 font-medium">Method</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 font-medium">Location</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {loginHistory.map((ev) => (
                <tr key={ev.id}>
                  <td className="py-2 pr-3 whitespace-nowrap">{new Date(ev.created_at).toLocaleString()}</td>
                  <td className="py-2 pr-3">
                    {ev.browser} · {ev.os} ({ev.device_type})
                  </td>
                  <td className="py-2 pr-3 capitalize">{ev.method.replace("_", " ")}</td>
                  <td className="py-2 pr-3">
                    <span className={ev.status === "success" ? "nexus-badge-success rounded px-1.5 py-0.5" : "nexus-badge-error rounded px-1.5 py-0.5"}>
                      {ev.status}
                    </span>
                  </td>
                  <td className="py-2 text-[var(--text-muted)]">{ev.location_hint || ev.ip_prefix || "Not provided by network"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 6. Account Recovery */}
      <div className="neural-surface p-5 space-y-3">
        <div className="flex items-center gap-2 border-b pb-2.5">
          <ShieldAlert className="h-4 w-4 text-[var(--accent-primary)]" />
          <h3 className="font-display text-sm font-semibold">Account Recovery Email</h3>
        </div>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            recoveryMutation.mutate();
          }}
        >
          <div className="flex-1 min-w-[210px]">
            <label className="block font-medium mb-1">Backup Recovery Email</label>
            <input
              type="email"
              required
              value={recoveryEmail}
              onChange={(e) => setRecoveryEmail(e.target.value)}
              placeholder="backup-admin@company.com"
              className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none"
            />
          </div>
          {user?.has_local_password && (
            <div className="w-full sm:w-56">
              <label className="block font-medium mb-1">Current Password</label>
              <input
                type="password"
                required
                value={recoveryPw}
                onChange={(e) => setRecoveryPw(e.target.value)}
                placeholder="Verify password"
                className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none"
              />
            </div>
          )}
          <button
            type="submit"
            disabled={recoveryMutation.isPending}
            className="nexus-btn-primary rounded-xl px-4 py-2 font-medium"
          >
            Save Recovery Email
          </button>
        </form>
      </div>

      {/* Disable MFA Reauthentication Modal */}
      {disableModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4" role="dialog" aria-modal="true">
          <div className="neural-glass-premium w-full max-w-sm p-5 space-y-4 text-xs">
            <h3 className="font-display text-sm font-semibold">Reauthenticate to Disable MFA</h3>
            <p className="text-[var(--text-secondary)]">
              {user?.has_local_password
                ? "Enter your current account password to disable two-factor authentication."
                : "Enter a current 6-digit authenticator code or recovery code to disable MFA."}
            </p>
            <input
              type={user?.has_local_password ? "password" : "text"}
              value={disableAuthInput}
              onChange={(e) => setDisableAuthInput(e.target.value)}
              placeholder={user?.has_local_password ? "Current password" : "6-digit code"}
              className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDisableModalOpen(false)}
                className="rounded-xl border bg-[var(--bg-surface-alt)] px-3.5 py-2"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!disableAuthInput || disableMfaMutation.isPending}
                onClick={() => disableMfaMutation.mutate()}
                className="rounded-xl bg-[var(--status-error)] px-3.5 py-2 font-medium text-white"
              >
                Confirm Disable
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ReqItem({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1 ${ok ? "text-[var(--status-success)] font-medium" : ""}`}>
      <CheckCircle2 className="h-3 w-3" />
      {label}
    </span>
  );
}
