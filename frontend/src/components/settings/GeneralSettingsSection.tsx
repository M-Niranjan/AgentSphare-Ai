"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useMutation } from "@tanstack/react-query";
import {
  Camera,
  Check,
  Crop,
  Edit3,
  Globe,
  Mail,
  MapPin,
  MoreVertical,
  Phone,
  Shield,
  Trash2,
  Upload,
  UserCheck,
  X,
} from "lucide-react";

import { apiFetch, apiUpload } from "@/lib/api";
import { useActiveAgent, useAuth } from "@/components/providers/AppProviders";
import { GlassSelect } from "@/components/ui/GlassControls";
import type { UserProfile } from "@/types/api";

const CameraCaptureModal = dynamic(
  () => import("./CameraCaptureModal").then((m) => m.CameraCaptureModal),
  { ssr: false }
);
const ImageCropModal = dynamic(
  () => import("./ImageCropModal").then((m) => m.ImageCropModal),
  { ssr: false }
);

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const LANGUAGE_OPTIONS = [
  { value: "en", label: "English (Global)" },
  { value: "en-IN", label: "English (India)" },
  { value: "en-GB", label: "English (UK)" },
  { value: "hi", label: "Hindi" },
  { value: "es", label: "Spanish" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
  { value: "ja", label: "Japanese" },
];

const TIMEZONE_OPTIONS = [
  { value: "UTC", label: "UTC (Coordinated Universal Time)" },
  { value: "Asia/Kolkata", label: "Asia/Kolkata (IST, UTC+05:30)" },
  { value: "America/New_York", label: "America/New_York (EST/EDT)" },
  { value: "America/Los_Angeles", label: "America/Los_Angeles (PST/PDT)" },
  { value: "Europe/London", label: "Europe/London (GMT/BST)" },
  { value: "Europe/Berlin", label: "Europe/Berlin (CET/CEST)" },
  { value: "Asia/Singapore", label: "Asia/Singapore (SGT, UTC+08:00)" },
];

export function GeneralSettingsSection({
  onDirtyChange,
}: {
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { user, updateUserProfileState } = useAuth();
  const { activeAgentId, setActiveAgentId, agents } = useActiveAgent();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const photoMenuRef = useRef<HTMLDivElement | null>(null);

  const [photoMenuOpen, setPhotoMenuOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [isObjectUrlCrop, setIsObjectUrlCrop] = useState(false);

  const [editing, setEditing] = useState(false);
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Form fields
  const [fullName, setFullName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [organisationName, setOrganisationName] = useState("");
  const [professionalRole, setProfessionalRole] = useState("");
  const [bio, setBio] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [preferredLanguage, setPreferredLanguage] = useState("en");
  const [timezone, setTimezone] = useState("UTC");
  const [defaultAgent, setDefaultAgent] = useState<string>("");
  const [currentPassword, setCurrentPassword] = useState("");

  const authorisedAgents = useMemo(() => {
    if (!user) return [];
    if (user.role === "platform_admin") return agents;
    return agents.filter((a) => user.organisation_ids.includes(a.organisation_id));
  }, [agents, user]);

  function resetFormFromUser() {
    if (!user) return;
    setFullName(user.full_name || "");
    setDisplayName(user.display_name || "");
    setEmail(user.email || "");
    setPhone(user.phone || "");
    setOrganisationName(user.organisation_name || "");
    setProfessionalRole(user.professional_role || "");
    setBio(user.bio || "");
    setCity(user.city || "");
    setCountry(user.country || "");
    setPreferredLanguage(user.preferred_language || "en");
    setTimezone(user.timezone || "UTC");
    setDefaultAgent(activeAgentId || authorisedAgents[0]?.id || "");
    setCurrentPassword("");
  }

  useEffect(() => {
    if (!editing) resetFormFromUser();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, activeAgentId]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (photoMenuRef.current && !photoMenuRef.current.contains(e.target as Node)) {
        setPhotoMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const isDirty = useMemo(() => {
    if (!editing || !user) return false;
    return (
      fullName !== (user.full_name || "") ||
      displayName !== (user.display_name || "") ||
      email !== (user.email || "") ||
      phone !== (user.phone || "") ||
      organisationName !== (user.organisation_name || "") ||
      professionalRole !== (user.professional_role || "") ||
      bio !== (user.bio || "") ||
      city !== (user.city || "") ||
      country !== (user.country || "") ||
      preferredLanguage !== (user.preferred_language || "en") ||
      timezone !== (user.timezone || "UTC") ||
      (Boolean(defaultAgent) && defaultAgent !== (activeAgentId || ""))
    );
  }, [
    editing,
    user,
    fullName,
    displayName,
    email,
    phone,
    organisationName,
    professionalRole,
    bio,
    city,
    country,
    preferredLanguage,
    timezone,
    defaultAgent,
    activeAgentId,
  ]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const sensitiveFieldChanged = Boolean(
    user && (email.trim().toLowerCase() !== user.email.toLowerCase() || (phone.trim() || null) !== (user.phone || null))
  );

  const saveProfileMutation = useMutation({
    mutationFn: () => {
      if (fullName.trim().length < 2) {
        throw new Error("Full Name must be at least 2 characters.");
      }
      if (!email.includes("@")) {
        throw new Error("Enter a valid email address.");
      }
      if (sensitiveFieldChanged && user?.has_local_password && !currentPassword) {
        throw new Error("Enter your current password to verify changes to your email or phone number.");
      }
      return apiFetch<UserProfile>("/auth/profile", {
        method: "PUT",
        body: JSON.stringify({
          full_name: fullName.trim(),
          display_name: displayName.trim() || null,
          email: email.trim().toLowerCase(),
          phone: phone.trim() || null,
          organisation_name: organisationName.trim() || null,
          professional_role: professionalRole.trim() || null,
          bio: bio.trim(),
          city: city.trim() || null,
          country: country.trim() || null,
          preferred_language: preferredLanguage,
          timezone,
          default_agent_id: defaultAgent || null,
          current_password: currentPassword || null,
        }),
      });
    },
    onSuccess: (updated) => {
      updateUserProfileState(updated);
      if (defaultAgent) setActiveAgentId(defaultAgent);
      setEditing(false);
      setCurrentPassword("");
      setFeedback({ type: "ok", text: "Profile details saved persistently." });
    },
    onError: (err: Error) => {
      setFeedback({ type: "err", text: err.message });
    },
  });

  const uploadAvatarMutation = useMutation({
    mutationFn: (blob: Blob) => {
      const fd = new FormData();
      fd.append("file", blob, "avatar.webp");
      return apiUpload<{ avatar_url: string }>("/auth/avatar", fd);
    },
    onSuccess: (res) => {
      if (user) {
        updateUserProfileState({ ...user, avatar_url: res.avatar_url });
      }
      closeCropModal();
      setFeedback({ type: "ok", text: "Profile photograph updated across workspace." });
    },
    onError: (err: Error) => {
      setFeedback({ type: "err", text: err.message });
    },
  });

  const removeAvatarMutation = useMutation({
    mutationFn: () => apiFetch<{ avatar_url: null }>("/auth/avatar", { method: "DELETE" }),
    onSuccess: () => {
      if (user) {
        updateUserProfileState({ ...user, avatar_url: null });
      }
      setPhotoMenuOpen(false);
      setFeedback({ type: "ok", text: "Profile photograph removed." });
    },
    onError: (err: Error) => {
      setFeedback({ type: "err", text: err.message });
    },
  });

  function closeCropModal() {
    if (cropSrc && isObjectUrlCrop) URL.revokeObjectURL(cropSrc);
    setCropSrc(null);
    setIsObjectUrlCrop(false);
  }

  function handleFileChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setFeedback({ type: "err", text: "Unsupported file format. Choose a JPEG, PNG, or WebP image." });
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setFeedback({ type: "err", text: "File exceeds the 5 MB upload limit. Choose a smaller photograph." });
      return;
    }
    const url = URL.createObjectURL(file);
    setIsObjectUrlCrop(true);
    setCropSrc(url);
    setFeedback(null);
  }

  function handleCancelEdit() {
    if (isDirty) {
      setDiscardDialogOpen(true);
      return;
    }
    setEditing(false);
    resetFormFromUser();
  }

  if (!user) return null;

  const accountTypeLabel = user.role === "platform_admin" ? "Platform Administrator" : "Agent Operator";
  const authProviderBadge =
    user.auth_provider === "firebase"
      ? "Google / Firebase SSO"
      : user.auth_provider === "hybrid"
      ? "Password + Firebase"
      : "Email & Password";

  return (
    <div className="space-y-5">
      {/* Hidden device image picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleFileChosen}
      />

      {/* Profile Header Card */}
      <div className="neural-surface p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div ref={photoMenuRef} className="relative shrink-0">
              {user.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt={user.full_name}
                  className="h-16 w-16 rounded-2xl object-cover border-2 border-[var(--border-subtle)]"
                />
              ) : (
                <div className="h-16 w-16 rounded-2xl nexus-btn-primary flex items-center justify-center text-xl font-bold">
                  {user.full_name.slice(0, 1).toUpperCase()}
                </div>
              )}

              <button
                type="button"
                aria-label="Manage profile photograph"
                onClick={() => setPhotoMenuOpen((o) => !o)}
                className="absolute -right-1.5 -bottom-1.5 rounded-full border bg-[var(--bg-elevated)] p-1.5 text-[var(--text-primary)] shadow hover:border-[var(--accent-primary)] transition-colors"
              >
                <Camera className="h-3.5 w-3.5" />
              </button>

              {photoMenuOpen && (
                <div className="neural-glass-premium page-fade-in absolute left-0 top-full mt-2 w-56 p-1.5 z-40 text-xs space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoMenuOpen(false);
                      setCameraOpen(true);
                    }}
                    className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bg-hover)]"
                  >
                    <Camera className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                    Take Photo using Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                    className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bg-hover)]"
                  >
                    <Upload className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
                    {user.avatar_url ? "Change Photo (Upload)" : "Upload from Device"}
                  </button>
                  {user.avatar_url && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setPhotoMenuOpen(false);
                          setIsObjectUrlCrop(false);
                          setCropSrc(user.avatar_url || null);
                        }}
                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bg-hover)]"
                      >
                        <Crop className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                        Crop Existing Photo
                      </button>
                      <button
                        type="button"
                        onClick={() => removeAvatarMutation.mutate()}
                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[var(--status-error)] hover:bg-[var(--status-error-bg)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove Photo
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-semibold truncate">{user.full_name}</h2>
                {user.display_name && (
                  <span className="rounded-md border bg-[var(--bg-surface-alt)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
                    @{user.display_name}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1 truncate">
                  <Mail className="h-3 w-3 text-[var(--text-muted)]" />
                  {user.email}
                </span>
                {user.professional_role && (
                  <span>· {user.professional_role}</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px] font-medium">
                <span className="nexus-badge-info inline-flex items-center gap-1 rounded-full px-2 py-0.5">
                  <Shield className="h-2.5 w-2.5" />
                  {accountTypeLabel}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border bg-[var(--bg-surface-alt)] px-2 py-0.5 text-[var(--text-secondary)]">
                  <UserCheck className="h-2.5 w-2.5" />
                  {authProviderBadge}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPhotoMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-surface-alt)] px-3 py-2 text-xs font-medium hover:bg-[var(--bg-hover)]"
            >
              <MoreVertical className="h-3.5 w-3.5" />
              Photo Options
            </button>
            {!editing ? (
              <button
                type="button"
                onClick={() => {
                  resetFormFromUser();
                  setEditing(true);
                  setFeedback(null);
                }}
                className="nexus-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Profile
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCancelEdit}
                className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-surface-alt)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--bg-hover)]"
              >
                <X className="h-3.5 w-3.5" />
                Cancel
              </button>
            )}
          </div>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            feedback.type === "ok"
              ? "nexus-badge-success border-[var(--status-success)]/30"
              : "nexus-badge-error border-[var(--status-error)]/30"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Profile Details Card */}
      <div className="neural-surface p-5 space-y-4 text-xs">
        <div className="flex items-center justify-between border-b pb-3">
          <div>
            <h3 className="font-display text-sm font-semibold">Personal &amp; Workspace Identity</h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              {editing
                ? "Modify your personal information, regional preferences, and authorised default agent context."
                : "Read-only summary of your saved profile. Click Edit Profile to make changes."}
            </p>
          </div>
          {isDirty && (
            <span className="nexus-badge-warning rounded-full px-2.5 py-0.5 text-[10px] font-medium">
              Unsaved changes
            </span>
          )}
        </div>

        {!editing ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <ReadOnlyField label="Full Name" value={user.full_name} />
            <ReadOnlyField label="Display Name" value={user.display_name || "—"} />
            <ReadOnlyField label="Email Address" value={user.email} />
            <ReadOnlyField
              label="Phone Number"
              value={user.phone || "Not configured"}
              icon={<Phone className="h-3 w-3" />}
            />
            <ReadOnlyField label="Organisation" value={user.organisation_name || "—"} />
            <ReadOnlyField label="Professional Role" value={user.professional_role || accountTypeLabel} />
            <ReadOnlyField
              label="Location"
              value={[user.city, user.country].filter(Boolean).join(", ") || "Not specified"}
              icon={<MapPin className="h-3 w-3" />}
            />
            <ReadOnlyField
              label="Language & Time Zone"
              value={`${user.preferred_language || "en"} · ${user.timezone || "UTC"}`}
              icon={<Globe className="h-3 w-3" />}
            />
            <ReadOnlyField
              label="Default Active Agent"
              value={agents.find((a) => a.id === activeAgentId)?.name || "Not selected"}
            />
            <div className="sm:col-span-2 lg:col-span-3 neural-elevated p-3">
              <span className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Professional Bio</span>
              <p className="mt-1 text-[var(--text-primary)] leading-relaxed">
                {user.bio?.trim() ? user.bio : "No professional bio added yet."}
              </p>
            </div>
          </div>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveProfileMutation.mutate();
            }}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <FieldInput label="Full Name *" value={fullName} onChange={setFullName} required minLength={2} />
              <FieldInput label="Display Name" value={displayName} onChange={setDisplayName} placeholder="Optional short handle" />
              <FieldInput
                label="Email Address *"
                type="email"
                value={email}
                onChange={setEmail}
                disabled={user.auth_provider === "firebase"}
                hint={user.auth_provider === "firebase" ? "Managed by Google/Firebase SSO" : undefined}
                required
              />
              <FieldInput label="Phone Number" type="tel" value={phone} onChange={setPhone} placeholder="+91 98xxxxxx" />
              <FieldInput label="Organisation" value={organisationName} onChange={setOrganisationName} />
              <FieldInput label="Professional Role" value={professionalRole} onChange={setProfessionalRole} placeholder="e.g. AI Operations Lead" />
              <FieldInput label="City" value={city} onChange={setCity} />
              <FieldInput label="Country" value={country} onChange={setCountry} />

              <div>
                <label className="block font-medium mb-1">Preferred Language</label>
                <GlassSelect
                  ariaLabel="Preferred Language"
                  value={preferredLanguage}
                  onChange={setPreferredLanguage}
                  options={LANGUAGE_OPTIONS}
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Time Zone</label>
                <GlassSelect
                  ariaLabel="Time Zone"
                  value={timezone}
                  onChange={setTimezone}
                  options={TIMEZONE_OPTIONS}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Default Active Agent Context (Authorised Agents Only)</label>
                <GlassSelect
                  ariaLabel="Default Active Agent Context"
                  value={defaultAgent}
                  onChange={setDefaultAgent}
                  options={authorisedAgents.map((a) => ({
                    value: a.id,
                    label: a.name,
                    sublabel: a.is_simulated ? "Simulated Demo" : a.company_name,
                    dotColor: a.avatar_color,
                  }))}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Professional Bio</label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  maxLength={1000}
                  placeholder="Briefly describe your domain focus and AI agent objectives..."
                  className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
            </div>

            {sensitiveFieldChanged && user.has_local_password && (
              <div className="rounded-xl border border-[var(--status-warning)]/40 bg-[var(--status-warning-bg)] p-3 space-y-2">
                <div className="font-medium text-[var(--status-warning)]">
                  Sensitive Change Verification Required
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Confirm your current password before updating your email address or phone number.
                </p>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password to verify"
                  className="w-full sm:w-80 rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={handleCancelEdit}
                className="rounded-xl border bg-[var(--bg-surface-alt)] px-4 py-2 font-medium hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saveProfileMutation.isPending}
                className="nexus-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-medium"
              >
                <Check className="h-3.5 w-3.5" />
                {saveProfileMutation.isPending ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Unsaved changes confirmation dialog */}
      {discardDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Discard Unsaved Changes"
        >
          <div className="neural-glass-premium w-full max-w-sm p-5 space-y-4 text-xs">
            <h3 className="font-display text-sm font-semibold">Discard Unsaved Profile Changes?</h3>
            <p className="text-[var(--text-secondary)] leading-relaxed">
              You have modified profile fields that have not been saved yet. Discarding will revert them to your last saved profile.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDiscardDialogOpen(false)}
                className="rounded-xl border bg-[var(--bg-surface-alt)] px-3.5 py-2 font-medium hover:bg-[var(--bg-hover)]"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setDiscardDialogOpen(false);
                  setEditing(false);
                  resetFormFromUser();
                }}
                className="rounded-xl bg-[var(--status-error)] px-3.5 py-2 font-medium text-white"
              >
                Discard Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lazy-loaded Camera Capture & Crop Modals */}
      {cameraOpen && (
        <CameraCaptureModal
          onCapture={(_file, url) => {
            setCameraOpen(false);
            setIsObjectUrlCrop(true);
            setCropSrc(url);
          }}
          onFallbackUpload={() => fileInputRef.current?.click()}
          onClose={() => setCameraOpen(false)}
        />
      )}

      {cropSrc && (
        <ImageCropModal
          imageSrc={cropSrc}
          saving={uploadAvatarMutation.isPending}
          errorMsg={uploadAvatarMutation.error?.message || null}
          onSaveBlob={async (blob) => {
            await uploadAvatarMutation.mutateAsync(blob);
          }}
          onCancel={closeCropModal}
        />
      )}
    </div>
  );
}

function ReadOnlyField({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="neural-elevated p-3">
      <span className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
        {icon}
        {label}
      </span>
      <div className="mt-0.5 font-semibold text-[var(--text-primary)] truncate">{value}</div>
    </div>
  );
}

function FieldInput({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  required,
  disabled,
  hint,
  minLength,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  hint?: string;
  minLength?: number;
}) {
  return (
    <div>
      <label className="block font-medium mb-1">{label}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        minLength={minLength}
        className="w-full rounded-xl border bg-[var(--bg-input)] px-3 py-2 outline-none focus:border-[var(--accent-primary)] disabled:opacity-60"
      />
      {hint && <span className="mt-1 block text-[10px] text-[var(--text-muted)]">{hint}</span>}
    </div>
  );
}
