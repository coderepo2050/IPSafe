import { createTheme, responsiveFontSizes, Theme } from "@mui/material/styles";
import { horizonTokens as t } from "./horizonTokens";

/**
 * Horizon UI — Material UI theme object.
 *
 * Kept in a dedicated file; do NOT merge with materialDashboardTheme or tcs-dark theme.
 */
export const createHorizonUiMuiTheme = (): Theme => {
  const base = createTheme({
    palette: {
      mode: "light",
      primary: {
        main:         t.colors.primary,
        light:        t.colors.primaryLight,
        dark:         t.colors.primaryDark,
        contrastText: t.colors.textInverse,
      },
      secondary: {
        main:         t.colors.secondary,
        dark:         t.colors.secondaryDark,
        contrastText: t.colors.textPrimary,
      },
      background: {
        default: t.colors.background,
        paper:   t.colors.surfaceCard,
      },
      text: {
        primary:   t.colors.textPrimary,
        secondary: t.colors.textSecondary,
      },
      success: { main: t.colors.success, light: t.colors.successBg },
      warning: { main: t.colors.warning, light: t.colors.warningBg },
      error:   { main: t.colors.error,   light: t.colors.errorBg   },
      info:    { main: t.colors.info,    light: t.colors.infoBg    },
      divider: t.colors.divider,
    },

    typography: {
      fontFamily: t.typography.fontFamily,
      fontWeightRegular: t.typography.fontWeightRegular,
      fontWeightMedium:  t.typography.fontWeightMedium,
      fontWeightBold:    t.typography.fontWeightBold,
      h1: { fontWeight: 700, fontSize: "2.5rem",  letterSpacing: "-0.02em",  color: t.colors.textPrimary },
      h2: { fontWeight: 700, fontSize: "2rem",    letterSpacing: "-0.015em", color: t.colors.textPrimary },
      h3: { fontWeight: 700, fontSize: "1.75rem", letterSpacing: "-0.01em",  color: t.colors.textPrimary },
      h4: { fontWeight: 700, fontSize: "1.5rem",                             color: t.colors.textPrimary },
      h5: { fontWeight: 600, fontSize: "1.125rem",                           color: t.colors.textPrimary },
      h6: { fontWeight: 600, fontSize: "1rem",                               color: t.colors.textPrimary },
      subtitle1: { fontWeight: 500, color: t.colors.textSecondary },
      subtitle2: { fontWeight: 500, color: t.colors.textSecondary },
      body1:     { fontWeight: 400, color: t.colors.textPrimary },
      body2:     { fontWeight: 400, color: t.colors.textSecondary },
      button:    { fontWeight: 600, textTransform: "none", letterSpacing: "0.01em" },
      caption:   { color: t.colors.textSecondary },
    },

    shape: { borderRadius: 16 },

    shadows: [
      "none",
      t.shadows.input,
      t.shadows.card,
      t.shadows.card,
      t.shadows.card,
      t.shadows.card,
      t.shadows.card,
      t.shadows.cardHover,
      t.shadows.cardHover,
      t.shadows.cardHover,
      t.shadows.cardHover,
      t.shadows.cardHover,
      t.shadows.cardHover,
      t.shadows.cardHover,
      t.shadows.cardHover,
      t.shadows.cardHover,
      t.shadows.cardHover,
      t.shadows.cardHover,
      t.shadows.cardHover,
      t.shadows.cardHover,
      t.shadows.cardHover,
      t.shadows.cardHover,
      t.shadows.cardHover,
      t.shadows.cardHover,
      t.shadows.cardHover,
    ] as Theme["shadows"],

    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: {
            backgroundColor: t.colors.background,
            color: t.colors.textPrimary,
          },
        },
      },

      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundColor: t.colors.surfaceCard,
            backgroundImage: "none",
            borderRadius: 16,
            border: `1px solid ${t.colors.border}`,
            boxShadow: t.shadows.card,
          },
        },
      },

      MuiCard: {
        styleOverrides: {
          root: {
            backgroundColor: t.colors.surfaceCard,
            backgroundImage: "none",
            borderRadius: 20,
            border: `1px solid ${t.colors.border}`,
            boxShadow: t.shadows.card,
            "&:hover": {
              boxShadow: t.shadows.cardHover,
            },
          },
        },
      },

      MuiButton: {
        styleOverrides: {
          root: {
            borderRadius: 9999,
            fontWeight: 600,
            textTransform: "none",
            boxShadow: "none",
            padding: "8px 24px",
            "&:hover": { boxShadow: "none" },
          },
          contained: {
            background: `linear-gradient(135deg, ${t.colors.gradientStart} 0%, ${t.colors.gradientEnd} 100%)`,
            color: t.colors.textInverse,
            "&:hover": {
              background: `linear-gradient(135deg, ${t.colors.primaryDark} 0%, ${t.colors.primary} 100%)`,
              boxShadow: t.shadows.button,
            },
          },
          outlined: {
            borderColor: t.colors.border,
            color: t.colors.textPrimary,
            "&:hover": {
              borderColor: t.colors.primary,
              backgroundColor: `${t.colors.primary}0D`,
            },
          },
          text: {
            color: t.colors.primary,
            "&:hover": { backgroundColor: `${t.colors.primary}0D` },
          },
          sizeSmall:  { padding: "4px 16px",  fontSize: "0.8125rem" },
          sizeLarge:  { padding: "12px 32px",  fontSize: "1rem" },
        },
      },

      MuiIconButton: {
        styleOverrides: {
          root: {
            borderRadius: 12,
            "&:hover": { backgroundColor: `${t.colors.primary}0D` },
          },
        },
      },

      MuiTextField: {
        defaultProps: { variant: "outlined" },
        styleOverrides: {
          root: {
            "& .MuiOutlinedInput-root": {
              borderRadius: 10,
              backgroundColor: t.colors.surfaceCard,
              "& fieldset": { borderColor: t.colors.border },
              "&:hover fieldset": { borderColor: t.colors.primary },
              "&.Mui-focused fieldset": { borderColor: t.colors.primary, borderWidth: 2 },
            },
          },
        },
      },

      MuiInputBase: {
        styleOverrides: {
          root: {
            borderRadius: 10,
            fontSize: "0.9375rem",
          },
        },
      },

      MuiSelect: {
        styleOverrides: {
          root: { borderRadius: 10 },
        },
      },

      MuiChip: {
        styleOverrides: {
          root: {
            borderRadius: 9999,
            fontWeight: 600,
            fontSize: "0.75rem",
          },
          colorPrimary: {
            backgroundColor: `${t.colors.primary}1A`,
            color: t.colors.primary,
          },
          colorSuccess: {
            backgroundColor: t.colors.successBg,
            color: t.colors.success,
          },
          colorWarning: {
            backgroundColor: t.colors.warningBg,
            color: "#B7840A",
          },
          colorError: {
            backgroundColor: t.colors.errorBg,
            color: t.colors.error,
          },
          colorInfo: {
            backgroundColor: t.colors.infoBg,
            color: "#0284C7",
          },
        },
      },

      MuiTab: {
        styleOverrides: {
          root: {
            textTransform: "none",
            fontWeight: 600,
            fontSize: "0.9375rem",
            minHeight: 44,
            "&.Mui-selected": { color: t.colors.primary },
          },
        },
      },

      MuiTabs: {
        styleOverrides: {
          indicator: {
            backgroundColor: t.colors.primary,
            height: 3,
            borderRadius: "3px 3px 0 0",
          },
        },
      },

      MuiTableHead: {
        styleOverrides: {
          root: {
            "& .MuiTableCell-head": {
              backgroundColor: t.colors.background,
              color: t.colors.primary,
              fontWeight: 700,
              fontSize: "0.75rem",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              borderBottom: `2px solid ${t.colors.border}`,
            },
          },
        },
      },

      MuiTableRow: {
        styleOverrides: {
          root: {
            "&:hover": { backgroundColor: `${t.colors.primary}06` },
            "&:last-child td": { border: 0 },
          },
        },
      },

      MuiTableCell: {
        styleOverrides: {
          root: {
            borderBottom: `1px solid ${t.colors.divider}`,
            color: t.colors.textPrimary,
          },
        },
      },

      MuiDialog: {
        styleOverrides: {
          paper: {
            borderRadius: 20,
            boxShadow: "0px 24px 80px rgba(67, 24, 255, 0.15)",
          },
        },
      },

      MuiTooltip: {
        styleOverrides: {
          tooltip: {
            backgroundColor: t.colors.textPrimary,
            borderRadius: 8,
            fontSize: "0.75rem",
            fontWeight: 500,
          },
          arrow: { color: t.colors.textPrimary },
        },
      },

      MuiLinearProgress: {
        styleOverrides: {
          root: {
            borderRadius: 9999,
            backgroundColor: `${t.colors.primary}1A`,
          },
          bar: {
            borderRadius: 9999,
            background: `linear-gradient(90deg, ${t.colors.gradientStart}, ${t.colors.gradientEnd})`,
          },
        },
      },

      MuiCircularProgress: {
        styleOverrides: {
          colorPrimary: { color: t.colors.primary },
        },
      },

      MuiAlert: {
        styleOverrides: {
          root: { borderRadius: 12, fontWeight: 500 },
          standardSuccess: { backgroundColor: t.colors.successBg, color: "#065F46" },
          standardWarning: { backgroundColor: t.colors.warningBg, color: "#92400E" },
          standardError:   { backgroundColor: t.colors.errorBg,   color: "#991B1B" },
          standardInfo:    { backgroundColor: t.colors.infoBg,    color: "#0C4A6E" },
        },
      },

      MuiSwitch: {
        styleOverrides: {
          switchBase: {
            "&.Mui-checked": { color: t.colors.primary },
            "&.Mui-checked + .MuiSwitch-track": { backgroundColor: t.colors.primary },
          },
        },
      },

      MuiCheckbox: {
        styleOverrides: {
          root: {
            color: t.colors.border,
            "&.Mui-checked": { color: t.colors.primary },
          },
        },
      },

      MuiRadio: {
        styleOverrides: {
          root: {
            color: t.colors.border,
            "&.Mui-checked": { color: t.colors.primary },
          },
        },
      },

      MuiAccordion: {
        styleOverrides: {
          root: {
            borderRadius: "12px !important",
            border: `1px solid ${t.colors.border}`,
            boxShadow: "none",
            "&:before": { display: "none" },
            "&.Mui-expanded": { margin: 0 },
          },
        },
      },

      MuiSnackbar: {
        styleOverrides: {
          root: { bottom: 24 },
        },
      },

      MuiMenu: {
        styleOverrides: {
          paper: {
            borderRadius: 16,
            border: `1px solid ${t.colors.border}`,
            boxShadow: t.shadows.cardHover,
          },
        },
      },

      MuiMenuItem: {
        styleOverrides: {
          root: {
            borderRadius: 8,
            margin: "2px 6px",
            fontSize: "0.9375rem",
            "&:hover": { backgroundColor: `${t.colors.primary}0D` },
            "&.Mui-selected": {
              backgroundColor: `${t.colors.primary}1A`,
              color: t.colors.primary,
              fontWeight: 600,
            },
          },
        },
      },

      MuiBadge: {
        styleOverrides: {
          badge: {
            borderRadius: 9999,
            fontWeight: 700,
            fontSize: "0.6875rem",
          },
          colorPrimary: { backgroundColor: t.colors.primary },
          colorError:   { backgroundColor: t.colors.error   },
          colorSuccess: { backgroundColor: t.colors.success },
          colorWarning: { backgroundColor: t.colors.warning },
        },
      },

      MuiStepIcon: {
        styleOverrides: {
          root: { "&.Mui-active": { color: t.colors.primary }, "&.Mui-completed": { color: t.colors.success } },
        },
      },
    },
  });

  return responsiveFontSizes(base);
};
