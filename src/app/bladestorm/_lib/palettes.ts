export const PALETTES = {
  jade: { label: "Jade", colors: ["#6dffb0", "#3ff0d2", "#ffd76a", "#b9ff66"] },
  azure: { label: "Azure", colors: ["#6cc8ff", "#9f8cff", "#5ff3ff", "#e3f4ff"] },
  ember: { label: "Ember", colors: ["#ff9a4a", "#ffd166", "#ff5e5e", "#fff1c4"] },
  sakura: { label: "Sakura", colors: ["#ff8fd0", "#ffc4e6", "#c79bff", "#ffe9a8"] },
  gold: { label: "Gold", colors: ["#ffd76a", "#ffb347", "#fff2b0", "#ffcc33"] },
  frost: { label: "Frost", colors: ["#bfefff", "#8fd8ff", "#e8fbff", "#a9c8ff"] },
  inferno: { label: "Inferno", colors: ["#ff4d1a", "#ff9a1f", "#ffd23f", "#ff2e63"] },
  amethyst: { label: "Amethyst", colors: ["#b388ff", "#7c4dff", "#e1bee7", "#f3e5ff"] },
  ocean: { label: "Ocean", colors: ["#00e5ff", "#1de9b6", "#2979ff", "#a7ffeb"] },
  neon: { label: "Neon", colors: ["#ff2bd6", "#00fff0", "#faff00", "#7b61ff"] },
  sunset: { label: "Sunset", colors: ["#ff6e7f", "#ffb88c", "#ffd56f", "#c56cf0"] },
  toxic: { label: "Toxic", colors: ["#b6ff00", "#39ff14", "#e6ff6b", "#00ff9c"] },
  crimson: { label: "Crimson", colors: ["#ff1744", "#ff8a80", "#d50000", "#ffcdd2"] },
  silver: { label: "Silver", colors: ["#e6ecf2", "#b8c4d1", "#ffffff", "#9fb3c8"] },
  aurora: { label: "Aurora", colors: ["#43ffb0", "#5ad1ff", "#b46bff", "#ff7ad9"] },
  rainbow: { label: "Rainbow", colors: ["#ff5e5e", "#ffb347", "#ffe066", "#6dffb0", "#6cc8ff", "#c79bff"] },
} as const;

export type PaletteKey = keyof typeof PALETTES;
