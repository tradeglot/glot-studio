// Token file: brand colors for the Monaco themes, copied from tradeglot brand/tokens.json
// (semantic tokens and neutrals). Monaco needs literal colors, so this is the one place
// in the Studio that holds them; the rest of the UI uses the --tg-* CSS variables.
export const brand = {
  dark: {
    bg: "#0E0F1A",
    surface: "#161828",
    surface2: "#1E2135",
    border: "#2A2E48",
    text: "#ECEEF8",
    muted: "#A3A8C3",
    accentText: "#A99FFF",
    accentFill: "#6D5BFF",
    up: "#3D8BFF",
    down: "#FF7A3D",
    paper: "#2BB5A0",
  },
  light: {
    bg: "#F6F6FB",
    surface: "#FFFFFF",
    surface2: "#EEEEF6",
    border: "#DCDDEA",
    text: "#14152B",
    muted: "#5A5F7A",
    accentText: "#5B4BE0",
    accentFill: "#6D5BFF",
    up: "#2266DE",
    down: "#BA481A",
    paper: "#16796A",
  },
} as const;
