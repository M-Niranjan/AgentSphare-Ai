"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Fingerprint, Flame, Lock, Mail, Moon, ShieldCheck, Sparkles, Sun, User } from "lucide-react";

import { apiFetch, ApiError } from "@/lib/api";
import {
  formatFirebaseAuthError,
  isFirebaseConfigured,
  registerWithFirebaseEmail,
  signInWithFirebaseEmail,
  signInWithFirebaseGoogle,
} from "@/lib/firebase";
import { loginSchema, registerSchema } from "@/lib/schemas";
import { base64UrlToBuffer, bufferToBase64Url, isWebAuthnSupported } from "@/lib/webauthn-client";
import { useAuth, useTheme } from "@/components/providers/AppProviders";
import { AgentSphereLogo } from "@/components/ui/Logo";
import type { AuthResponse } from "@/types/api";

export default function LoginPage() {
  const router = useRouter();
  const { loginWithToken } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const firebaseEnabled = isFirebaseConfigured();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState(firebaseEnabled ? "" : "admin@agentsphere.ai");
  const [password, setPassword] = useState(firebaseEnabled ? "" : "AdminSphere@2026!");
  const [fullName, setFullName] = useState("");
  const [orgName, setOrgName] = useState("");
  const [mfaStep, setMfaStep] = useState(false);
  const [mfaCode, setMfaCode] = useState("");
  const [passkeySupported, setPasskeySupported] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setPasskeySupported(isWebAuthnSupported());
  }, []);

  async function exchangeFirebaseToken(idToken: string, nameOverride?: string, orgOverride?: string) {
    const res = await apiFetch<AuthResponse>("/auth/firebase", {
      method: "POST",
      body: JSON.stringify({
        id_token: idToken,
        full_name: nameOverride || undefined,
        organisation_name: orgOverride || undefined,
      }),
    });
    loginWithToken(res.access_token, res.user);
    router.push(res.user.role === "platform_admin" ? "/admin" : "/agent");
  }

  async function handleGoogleSignIn() {
    setError(null);
    setSubmitting(true);
    try {
      const { idToken, displayName } = await signInWithFirebaseGoogle();
      await exchangeFirebaseToken(idToken, displayName || undefined, orgName || undefined);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLocalDemoLogin(demoEmail: string, demoPassword: string) {
    setError(null);
    setEmail(demoEmail);
    setPassword(demoPassword);
    setSubmitting(true);
    try {
      const res = await apiFetch<AuthResponse>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: demoEmail, password: demoPassword }),
      });
      loginWithToken(res.access_token, res.user);
      router.push(res.user.role === "platform_admin" ? "/admin" : "/agent");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to connect to authentication service.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (mode === "login") {
      const parsed = loginSchema.safeParse({ email, password });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message || "Invalid credentials");
        return;
      }
      setSubmitting(true);
      try {
        if (firebaseEnabled && !mfaStep) {
          const idToken = await signInWithFirebaseEmail(parsed.data.email, parsed.data.password);
          await exchangeFirebaseToken(idToken);
        } else {
          const cleanCode = mfaCode.trim();
          const payload = mfaStep
            ? cleanCode.includes("-")
              ? { ...parsed.data, recovery_code: cleanCode }
              : { ...parsed.data, totp_code: cleanCode }
            : parsed.data;
          const res = await apiFetch<AuthResponse>("/auth/login", {
            method: "POST",
            body: JSON.stringify(payload),
          });
          loginWithToken(res.access_token, res.user);
          router.push(res.user.role === "platform_admin" ? "/admin" : "/agent");
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 428) {
          setMfaStep(true);
          setError(null);
        } else {
          setError(err instanceof ApiError ? err.message : firebaseEnabled ? formatFirebaseAuthError(err) : "Unable to connect to authentication service.");
        }
      } finally {
        setSubmitting(false);
      }
    } else {
      const parsed = registerSchema.safeParse({
        full_name: fullName,
        email,
        password,
        organisation_name: orgName || undefined,
      });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message || "Invalid registration details");
        return;
      }
      setSubmitting(true);
      try {
        if (firebaseEnabled) {
          const idToken = await registerWithFirebaseEmail(
            parsed.data.email,
            parsed.data.password,
            parsed.data.full_name
          );
          await exchangeFirebaseToken(idToken, parsed.data.full_name, parsed.data.organisation_name);
        } else {
          const res = await apiFetch<AuthResponse>("/auth/register", {
            method: "POST",
            body: JSON.stringify(parsed.data),
          });
          loginWithToken(res.access_token, res.user);
          router.push("/agent");
        }
      } catch (err) {
        setError(err instanceof ApiError ? err.message : firebaseEnabled ? formatFirebaseAuthError(err) : "Registration failed.");
      } finally {
        setSubmitting(false);
      }
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)] flex flex-col justify-between p-6">
      <div className="flex items-center justify-between max-w-6xl w-full mx-auto">
        <div className="flex items-center gap-2.5">
          <AgentSphereLogo size={36} />
          <div>
            <span className="font-semibold text-base tracking-tight">AgentSphere AI</span>
            <span className="block text-[11px] text-[var(--text-secondary)]">Autonomous Agent Intelligence Network</span>
          </div>
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle theme"
          className="rounded-lg border bg-[var(--bg-secondary)] p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>

      <main className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-2 gap-8 items-center my-8">
        <div className="space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border bg-[var(--bg-secondary)] px-3 py-1 text-xs font-medium text-[var(--accent-secondary)]">
            <Sparkles className="h-3.5 w-3.5" />
            Neural Intelligence Architecture
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight leading-tight">
            Autonomous Company AI Agents, Connected by Relevance.
          </h1>
          <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
            Publish updates across an enterprise agent network, route only to relevant partners using hybrid semantic
            scoring, and generate policy-grounded responses.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <div className="neural-surface p-3.5">
              <div className="text-xs font-semibold text-[var(--accent-primary)]">Hybrid Semantic Engine</div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                55% vector similarity + 20% subscriptions + 15% business graph + 10% feedback learning.
              </p>
            </div>
            <div className="neural-surface p-3.5">
              <div className="text-xs font-semibold text-[var(--accent-secondary)]">Grounded &amp; Isolated</div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Prompt-injection guards, authorised offer grounding, and strict organisation RBAC.
              </p>
            </div>
          </div>
        </div>

        <div className="neural-surface p-6 sm:p-8 page-fade-in">
          {firebaseEnabled && (
            <div className="mb-4 flex items-center justify-between rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-400">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Flame className="h-3.5 w-3.5" />
                Firebase Authentication Active
              </span>
              <span className="text-[10px] opacity-85">RS256 Verified</span>
            </div>
          )}

          <div className="neural-segmented flex gap-1 rounded-xl p-1 mb-6 text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`flex-1 rounded-md py-2 transition-colors ${
                mode === "login" ? "bg-[var(--accent-primary)] text-white" : "text-[var(--text-secondary)]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`flex-1 rounded-md py-2 transition-colors ${
                mode === "register" ? "bg-[var(--accent-primary)] text-white" : "text-[var(--text-secondary)]"
              }`}
            >
              Register Operator
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <>
                <div>
                  <label className="block text-xs font-medium mb-1.5">Full Name</label>
                  <div className="flex items-center gap-2 rounded-lg border bg-[var(--bg-elevated)] px-3 py-2">
                    <User className="h-4 w-4 text-[var(--text-muted)]" />
                    <input
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="w-full bg-transparent text-sm outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5">Organisation Name (Optional)</label>
                  <input
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="Acme FinTech Labs"
                    className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 text-sm outline-none"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium mb-1.5">Email Address</label>
              <div className="flex items-center gap-2 rounded-lg border bg-[var(--bg-elevated)] px-3 py-2">
                <Mail className="h-4 w-4 text-[var(--text-muted)]" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full bg-transparent text-sm outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">Password</label>
              <div className="flex items-center gap-2 rounded-lg border bg-[var(--bg-elevated)] px-3 py-2">
                <Lock className="h-4 w-4 text-[var(--text-muted)]" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-transparent text-sm outline-none"
                />
              </div>
            </div>

            {mode === "login" && mfaStep && (
              <div className="rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-selected-bg)] p-3 space-y-2">
                <label className="block text-xs font-medium text-[var(--accent-selected-fg)]">
                  Two-Factor Verification Code (6-digit TOTP or Recovery Code)
                </label>
                <input
                  type="text"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="123456 or ABCD-EF12"
                  className="w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 text-sm font-mono outline-none"
                  autoFocus
                />
              </div>
            )}

            {error && (
              <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2.5 text-sm font-medium text-white transition-colors disabled:opacity-60"
            >
              {submitting ? "Authenticating..." : mfaStep ? "Verify Code & Sign In" : mode === "login" ? "Enter AgentSphere" : "Create Operator Account"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {mode === "login" && passkeySupported && (
            <button
              type="button"
              disabled={submitting}
              onClick={async () => {
                setError(null);
                setSubmitting(true);
                try {
                  const opts = await apiFetch<{
                    challenge_token: string;
                    publicKey: {
                      challenge: string;
                      rpId: string;
                      timeout: number;
                      userVerification: UserVerificationRequirement;
                      allowCredentials: { type: "public-key"; id: string }[];
                    };
                  }>("/auth/passkeys/login/options", {
                    method: "POST",
                    body: JSON.stringify({ email: email.trim() || null }),
                  });
                  const cred = (await navigator.credentials.get({
                    publicKey: {
                      ...opts.publicKey,
                      challenge: base64UrlToBuffer(opts.publicKey.challenge),
                      allowCredentials: (opts.publicKey.allowCredentials || []).map((c) => ({
                        type: "public-key",
                        id: base64UrlToBuffer(c.id),
                      })),
                    },
                  })) as PublicKeyCredential | null;
                  if (!cred) throw new Error("Passkey sign-in was cancelled.");
                  const assertResp = cred.response as AuthenticatorAssertionResponse;
                  const res = await apiFetch<AuthResponse>("/auth/passkeys/login/verify", {
                    method: "POST",
                    body: JSON.stringify({
                      challenge_token: opts.challenge_token,
                      credential_id: cred.id,
                      client_data_json: bufferToBase64Url(assertResp.clientDataJSON),
                      authenticator_data: bufferToBase64Url(assertResp.authenticatorData),
                      signature: bufferToBase64Url(assertResp.signature),
                    }),
                  });
                  loginWithToken(res.access_token, res.user);
                  router.push(res.user.role === "platform_admin" ? "/admin" : "/agent");
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Passkey sign-in failed.");
                } finally {
                  setSubmitting(false);
                }
              }}
              className="mt-2.5 w-full inline-flex items-center justify-center gap-2 rounded-lg border bg-[var(--bg-elevated)] hover:border-[var(--accent-primary)] px-4 py-2 text-xs font-medium transition-colors disabled:opacity-60"
            >
              <Fingerprint className="h-4 w-4 text-[var(--accent-primary)]" />
              Sign in with Passkey / Biometrics
            </button>
          )}

          {firebaseEnabled && (
            <div className="mt-3">
              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogleSignIn}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border bg-[var(--bg-elevated)] hover:border-[var(--accent-primary)] px-4 py-2.5 text-xs font-medium transition-colors disabled:opacity-60"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.4c-.2 1.2-1.5 3.6-5.4 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.2 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
                  />
                </svg>
                Continue with Google (Firebase)
              </button>
            </div>
          )}

          {mode === "login" && (
            <div className="mt-5 pt-4 border-t space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                {firebaseEnabled ? "Quick Local Demo Sign-In (Bypass Firebase)" : "Seeded Local Demo Credentials"}
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleLocalDemoLogin("admin@agentsphere.ai", "AdminSphere@2026!")}
                  className="rounded-lg border bg-[var(--bg-elevated)] px-2.5 py-2 text-left hover:border-[var(--accent-primary)]"
                >
                  <span className="block font-medium">Platform Admin</span>
                  <span className="block text-[10px] text-[var(--text-muted)]">admin@agentsphere.ai</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleLocalDemoLogin("operator@agentsphere.ai", "OperatorSphere@2026!")}
                  className="rounded-lg border bg-[var(--bg-elevated)] px-2.5 py-2 text-left hover:border-[var(--accent-secondary)]"
                >
                  <span className="block font-medium">Agent Operator</span>
                  <span className="block text-[10px] text-[var(--text-muted)]">operator@agentsphere.ai</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      <footer className="max-w-6xl w-full mx-auto text-center text-[11px] text-[var(--text-muted)]">
        Simulated company agents (Swiggy AI, Flipkart AI, PhonePe AI, HDFC Bank AI, Bajaj Auto AI) are clearly labelled demonstrations.
      </footer>
    </div>
  );
}
