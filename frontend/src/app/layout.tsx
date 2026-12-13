import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/manrope/400.css";
import "@fontsource/manrope/500.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/outfit/500.css";
import "@fontsource/outfit/600.css";
import "@fontsource/outfit/700.css";
import "@fontsource/plus-jakarta-sans/400.css";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/600.css";
import "./globals.css";
import { AppProviders } from "@/components/providers/AppProviders";

export const metadata: Metadata = {
  title: "AgentSphere AI — Autonomous Multi-Agent Routing & Intelligence Platform",
  description:
    "Enterprise multi-agent network for semantic relevance routing, grounded LLM engagement, and real-time B2B workflow orchestration.",
};

const THEME_INIT_SCRIPT = `(function(){try{var r=document.documentElement;var ap=null;try{ap=JSON.parse(localStorage.getItem("agentsphere_appearance")||"null");}catch(e){}var t=(ap&&ap.mode)||localStorage.getItem("agentsphere_theme")||"dark";var d=t==="light"?false:t==="system"?!window.matchMedia("(prefers-color-scheme: light)").matches:true;r.classList.toggle("dark",d);var pr=(ap&&ap.preset)||(d?"midnight-sapphire":"pearl-platinum");if(!d)pr="pearl-platinum";r.dataset.preset=pr;var a=(ap&&ap.accent)||localStorage.getItem("agentsphere_accent");if(a){if(a==="blue")a="sapphire";if(a==="cyan")a="teal";r.dataset.accent=a;}var dn=(ap&&ap.density)||localStorage.getItem("agentsphere_density");if(dn)r.dataset.density=dn;var ff=ap&&ap.font_family;if(ff)r.dataset.font=ff;var fs=ap&&ap.font_size;if(fs)r.dataset.fontSize=fs;var cs=ap&&ap.card_style;if(cs)r.dataset.cardStyle=cs;var an=ap&&ap.animation_style;if(an)r.dataset.animation=an;var cv=null;try{cv=JSON.parse(localStorage.getItem("agentsphere_custom_accent_vars")||"null");}catch(e){}if(a==="custom"&&cv){Object.keys(cv).forEach(function(k){r.style.setProperty(k,cv[k]);});}var ax=null;try{ax=JSON.parse(localStorage.getItem("agentsphere_accessibility")||"null");}catch(e){}var rm=(ax&&ax.reduce_motion)||localStorage.getItem("agentsphere_reduced_motion")==="true";if(rm)r.dataset.reducedMotion="true";if(ax){if(ax.text_size)r.dataset.fontSize=ax.text_size;if(ax.high_contrast)r.dataset.highContrast="true";if(ax.enhanced_focus)r.dataset.enhancedFocus="true";if(ax.larger_touch_targets)r.dataset.largeTargets="true";if(ax.accessible_charts)r.dataset.accessibleCharts="true";if(ax.disable_decorative_animations)r.dataset.disableDecorative="true";}}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${GeistSans.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen antialiased font-sans">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
