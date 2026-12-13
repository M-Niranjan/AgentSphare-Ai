import type {
  AccessibilityPrefs,
  AppearancePrefs,
  NotificationPrefs,
  PrivacyPrefs,
  ThemePresetId,
} from "@/types/api";

export interface ThemePresetDefinition {
  id: ThemePresetId;
  name: string;
  mode: "light" | "dark";
  bg: string;
  surface: string;
  text: string;
  accent: string;
  defaultAccentId: string;
  subtitle: string;
}

export const THEME_PRESETS: ThemePresetDefinition[] = [
  {
    id: "pearl-platinum",
    name: "Pearl Platinum",
    mode: "light",
    bg: "#F1F5FA",
    surface: "#FFFFFF",
    text: "#0F172A",
    accent: "#2563EB",
    defaultAccentId: "sapphire",
    subtitle: "Soft cool-grey & pearl surfaces",
  },
  {
    id: "midnight-sapphire",
    name: "Midnight Sapphire",
    mode: "dark",
    bg: "#060B16",
    surface: "#101D33",
    text: "#F1F5F9",
    accent: "#2563EB",
    defaultAccentId: "sapphire",
    subtitle: "Deep enterprise navy",
  },
  {
    id: "obsidian-black",
    name: "Obsidian Black",
    mode: "dark",
    bg: "#09090B",
    surface: "#18181B",
    text: "#FAFAFA",
    accent: "#818CF8",
    defaultAccentId: "indigo",
    subtitle: "Neutral carbon monochrome",
  },
  {
    id: "royal-indigo",
    name: "Royal Indigo",
    mode: "dark",
    bg: "#100E24",
    surface: "#211C3D",
    text: "#EDE9FE",
    accent: "#8B5CF6",
    defaultAccentId: "violet",
    subtitle: "Rich twilight indigo canvas",
  },
  {
    id: "ocean-depth",
    name: "Ocean Depth",
    mode: "dark",
    bg: "#061C24",
    surface: "#102F3A",
    text: "#ECFEFF",
    accent: "#06B6D4",
    defaultAccentId: "teal",
    subtitle: "Abyssal cyan slate",
  },
  {
    id: "emerald-forest",
    name: "Emerald Forest",
    mode: "dark",
    bg: "#071C16",
    surface: "#123127",
    text: "#ECFDF5",
    accent: "#10B981",
    defaultAccentId: "emerald",
    subtitle: "Deep botanical pine",
  },
];

export const NAMED_ACCENT_PRESETS = [
  { id: "sapphire", label: "Sapphire Blue", hex: "#2563EB" },
  { id: "indigo", label: "Royal Indigo", hex: "#4F46E5" },
  { id: "violet", label: "Amethyst Violet", hex: "#7C3AED" },
  { id: "emerald", label: "Emerald Green", hex: "#059669" },
  { id: "teal", label: "Ocean Teal", hex: "#0D9488" },
  { id: "rose", label: "Rose Quartz", hex: "#DB2777" },
  { id: "amber", label: "Sunset Amber", hex: "#D97706" },
  { id: "crimson", label: "Crimson Red", hex: "#DC2626" },
] as const;

export const DEFAULT_APPEARANCE_PREFS: AppearancePrefs = {
  mode: "dark",
  preset: "midnight-sapphire",
  accent: "sapphire",
  custom_accent_hex: "#2563EB",
  font_family: "inter",
  font_size: "default",
  density: "comfortable",
  sidebar_mode: "expanded",
  card_style: "soft",
  animation_style: "standard",
};

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  categories: {
    relevant_intelligence: true,
    ai_responses: true,
    business_opportunities: true,
    new_conversations: true,
    agent_activity: true,
    routing_completion: true,
    processing_failures: true,
    system_announcements: true,
    account_activity: true,
  },
  channels: {
    in_app: true,
    browser: false,
    sound: false,
  },
  frequency: "instant",
  dnd: {
    enabled: false,
    start: "22:00",
    end: "07:00",
    timezone: "UTC",
    allow_critical_security: true,
  },
  realtime_toasts: true,
  sound: false,
};

export const DEFAULT_ACCESSIBILITY_PREFS: AccessibilityPrefs = {
  text_size: "default",
  high_contrast: false,
  reduce_motion: false,
  disable_decorative_animations: false,
  enhanced_focus: false,
  larger_touch_targets: false,
  accessible_charts: false,
  notification_sound: false,
};

export const DEFAULT_PRIVACY_PREFS: PrivacyPrefs = {
  profile_visibility: "network",
  email_visibility: "private",
  phone_visibility: "private",
  activity_visibility: "network",
  agent_discoverability: "network",
  personal_info_sharing: false,
};

function parseHex(hex: string): { r: number; g: number; b: number } | null {
  const m = hex.trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("")
  );
}

function mixRgb(a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }, t: number) {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

function relLuminance(c: { r: number; g: number; b: number }): number {
  const ch = [c.r, c.g, c.b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function deriveCustomAccentVars(hex: string, isDark: boolean) {
  const base = parseHex(hex) || { r: 37, g: 99, b: 235 };
  const darkened = mixRgb(base, { r: 0, g: 0, b: 0 }, 0.16);
  const lightened = mixRgb(base, { r: 255, g: 255, b: 255 }, 0.32);
  const softLightBg = mixRgb(base, { r: 255, g: 255, b: 255 }, 0.88);
  const lum = relLuminance(base);
  const primaryContrast = lum > 0.42 ? "#0F172A" : "#FFFFFF";
  return {
    "--accent-primary": toHex(base.r, base.g, base.b),
    "--accent-primary-hover": toHex(darkened.r, darkened.g, darkened.b),
    "--accent-secondary": isDark
      ? toHex(lightened.r, lightened.g, lightened.b)
      : toHex(darkened.r, darkened.g, darkened.b),
    "--accent-highlight": toHex(lightened.r, lightened.g, lightened.b),
    "--accent-selected-bg": isDark
      ? `rgba(${base.r}, ${base.g}, ${base.b}, 0.22)`
      : toHex(softLightBg.r, softLightBg.g, softLightBg.b),
    "--accent-selected-fg": isDark
      ? toHex(lightened.r, lightened.g, lightened.b)
      : toHex(darkened.r, darkened.g, darkened.b),
    "--accent-on-primary": primaryContrast,
    "--focus-ring": `rgba(${base.r}, ${base.g}, ${base.b}, ${isDark ? 0.42 : 0.35})`,
  };
}

export interface PasswordStrengthResult {
  score: number; // 0..4
  label: "Too weak" | "Fair" | "Good" | "Strong";
  checks: {
    minLength: boolean;
    uppercase: boolean;
    lowercase: boolean;
    number: boolean;
    symbol: boolean;
  };
}

export function evaluatePasswordStrength(pw: string): PasswordStrengthResult {
  const checks = {
    minLength: pw.length >= 8,
    uppercase: /[A-Z]/.test(pw),
    lowercase: /[a-z]/.test(pw),
    number: /[0-9]/.test(pw),
    symbol: /[^A-Za-z0-9]/.test(pw),
  };
  let passed = 0;
  if (checks.minLength) passed++;
  if (checks.uppercase && checks.lowercase) passed++;
  if (checks.number) passed++;
  if (checks.symbol || pw.length >= 12) passed++;
  const label: PasswordStrengthResult["label"] =
    !checks.minLength || passed <= 1
      ? "Too weak"
      : passed === 2
      ? "Fair"
      : passed === 3
      ? "Good"
      : "Strong";
  return { score: Math.min(4, passed), label, checks };
}

export function playNotificationChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
  } catch {
    // Ignore autoplay restriction if user hasn't interacted yet
  }
}
