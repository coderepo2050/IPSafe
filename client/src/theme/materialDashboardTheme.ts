import { PaletteMode } from "@mui/material";
import { Theme, ThemeOptions, createTheme, responsiveFontSizes } from "@mui/material/styles";

const baseTypography: ThemeOptions["typography"] = {
  fontFamily: '"Roboto", "Helvetica Neue", Arial, sans-serif',
  fontWeightLight: 300,
  fontWeightRegular: 400,
  fontWeightMedium: 500,
  fontWeightBold: 700,
  h1: { fontWeight: 700, fontSize: "2.75rem", letterSpacing: "-0.02em" },
  h2: { fontWeight: 700, fontSize: "2.25rem", letterSpacing: "-0.015em" },
  h3: { fontWeight: 700, fontSize: "1.875rem", letterSpacing: "-0.01em" },
  h4: { fontWeight: 700, fontSize: "1.5rem" },
  h5: { fontWeight: 600, fontSize: "1.125rem" },
  h6: { fontWeight: 600, fontSize: "1rem" },
  subtitle1: { fontWeight: 500, fontSize: "1rem" },
  subtitle2: { fontWeight: 500, fontSize: "0.875rem" },
  button: { fontWeight: 600, textTransform: "none", letterSpacing: "0.02em" },
};

const paletteByMode = (mode: PaletteMode): ThemeOptions["palette"] => {
  if (mode === "dark") {
    return {
      mode,
      primary: { main: "#1E88E5", dark: "#1565C0", light: "#42A5F5", contrastText: "#FFFFFF" },
      secondary: { main: "#EC407A", dark: "#C2185B", light: "#F48FB1", contrastText: "#FFFFFF" },
      info: { main: "#26C6DA" },
      success: { main: "#66BB6A" },
      warning: { main: "#FFA726" },
      error: { main: "#EF5350" },
      background: { default: "#0F172A", paper: "#1E293B" },
      text: { primary: "#E2E8F0", secondary: "#94A3B8" },
      divider: "rgba(148, 163, 184, 0.3)",
    };
  }

  return {
    mode,
    primary: { main: "#1A73E8", dark: "#1557B0", light: "#64B5F6", contrastText: "#FFFFFF" },
    secondary: { main: "#E91E63", dark: "#C2185B", light: "#F48FB1", contrastText: "#FFFFFF" },
    info: { main: "#26C6DA" },
    success: { main: "#43A047" },
    warning: { main: "#FB8C00" },
    error: { main: "#E53935" },
    background: { default: "#F5F7FB", paper: "#FFFFFF" },
    text: { primary: "#1F2933", secondary: "#52606D" },
    divider: "rgba(82, 96, 109, 0.12)",
  };
};

const componentOverrides: ThemeOptions["components"] = {
  MuiCssBaseline: {
    styleOverrides: (themeParam) => ({
      body: {
        backgroundImage:
          themeParam.palette.mode === "dark"
            ? "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)"
            : "linear-gradient(135deg, #F5F7FB 0%, #FFFFFF 100%)",
        minHeight: "100vh",
      },
      a: {
        color: themeParam.palette.primary.main,
      },
    }),
  },
  MuiPaper: {
    styleOverrides: {
      root: {
        borderRadius: 16,
        boxShadow:
          "0px 2px 4px rgba(15, 23, 42, 0.08), 0px 8px 16px rgba(15, 23, 42, 0.06)",
      },
    },
  },
  MuiCard: {
    defaultProps: {
      elevation: 0,
    },
    styleOverrides: {
      root: {
        borderRadius: 16,
        border: "1px solid rgba(15, 23, 42, 0.08)",
        boxShadow: "0px 12px 24px rgba(15, 23, 42, 0.08)",
      },
    },
  },
  MuiButton: {
    defaultProps: {
      disableElevation: true,
    },
    styleOverrides: {
      root: {
        borderRadius: 12,
        padding: "10px 18px",
        fontWeight: 600,
      },
      containedPrimary: {
        boxShadow: "0 12px 20px rgba(26, 115, 232, 0.25)",
      },
      containedSecondary: {
        boxShadow: "0 12px 20px rgba(236, 64, 122, 0.25)",
      },
      outlined: {
        borderWidth: 2,
        "&:hover": {
          borderWidth: 2,
        },
      },
    },
  },
  MuiAppBar: {
    styleOverrides: {
      root: {
        borderRadius: 16,
        margin: "16px",
        backdropFilter: "blur(12px)",
        backgroundColor: "rgba(30, 136, 229, 0.92)",
      },
    },
  },
  MuiListItemButton: {
    styleOverrides: {
      root: {
        borderRadius: 12,
        "&.Mui-selected": {
          background:
            "linear-gradient(90deg, rgba(26, 115, 232, 0.9) 0%, rgba(26, 115, 232, 0.75) 100%)",
          color: "#FFFFFF",
          "& .MuiListItemIcon-root": {
            color: "#FFFFFF",
          },
        },
      },
    },
  },
  MuiChip: {
    styleOverrides: {
      root: {
        fontWeight: 600,
        letterSpacing: "0.02em",
      },
    },
  },
};

export const createMaterialDashboardTheme = (mode: PaletteMode): Theme =>
  responsiveFontSizes(
    createTheme({
      palette: paletteByMode(mode),
      typography: baseTypography,
      shape: { borderRadius: 16 },
      components: componentOverrides,
    })
  );
