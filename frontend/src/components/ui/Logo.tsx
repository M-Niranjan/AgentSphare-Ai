import React from "react";

export function AgentSphereLogo({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="AgentSphere AI Logo"
      className="shrink-0"
    >
      <defs>
        <linearGradient id="ags-grad" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#22D3EE" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="36" height="36" rx="10" fill="url(#ags-grad)" fillOpacity="0.12" stroke="url(#ags-grad)" strokeWidth="1.5" />
      {/* Interconnected neural edges */}
      <line x1="20" y1="20" x2="11" y2="12" stroke="#6366F1" strokeWidth="1.6" strokeOpacity="0.85" />
      <line x1="20" y1="20" x2="29" y2="12" stroke="#22D3EE" strokeWidth="1.6" strokeOpacity="0.85" />
      <line x1="20" y1="20" x2="29" y2="28" stroke="#6366F1" strokeWidth="1.6" strokeOpacity="0.85" />
      <line x1="20" y1="20" x2="11" y2="28" stroke="#22D3EE" strokeWidth="1.6" strokeOpacity="0.85" />
      <line x1="11" y1="12" x2="29" y2="12" stroke="#94A3B8" strokeWidth="1" strokeOpacity="0.45" />
      <line x1="11" y1="28" x2="29" y2="28" stroke="#94A3B8" strokeWidth="1" strokeOpacity="0.45" />
      {/* Peripheral agent nodes */}
      <circle cx="11" cy="12" r="3" fill="#6366F1" />
      <circle cx="29" cy="12" r="3" fill="#22D3EE" />
      <circle cx="29" cy="28" r="3" fill="#6366F1" />
      <circle cx="11" cy="28" r="3" fill="#22D3EE" />
      {/* Central intelligence hub */}
      <circle cx="20" cy="20" r="4.5" fill="url(#ags-grad)" />
      <circle cx="20" cy="20" r="1.8" fill="#FFFFFF" />
    </svg>
  );
}
