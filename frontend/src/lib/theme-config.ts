/**
 * FlowMind has three colour themes. Each theme is a set of CSS variables in
 * app/globals.css, chosen with the `data-theme` attribute on <html>.
 *
 *   <html data-theme="midnight">  ->  :root[data-theme="midnight"] { --canvas: ...; }
 *
 * The choice is saved in localStorage. A tiny script in app/layout.tsx applies
 * it before the page is painted, so there is no flash of the wrong theme.
 *
 * This file has no React code, so the server layout can import it too.
 * The React hook lives in lib/theme.ts.
 */

export const THEMES = [
  { id: "midnight", label: "Midnight", description: "Dark · violet", dark: true },
  { id: "daylight", label: "Daylight", description: "Light · indigo", dark: false },
  { id: "ocean", label: "Ocean", description: "Dark · cyan", dark: true },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export const DEFAULT_THEME: ThemeId = "midnight";
export const THEME_STORAGE_KEY = "flowmind_theme";

/** Runs in <head> before the first paint (see app/layout.tsx). */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="midnight"||t==="daylight"||t==="ocean")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;
