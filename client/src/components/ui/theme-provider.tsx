import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { CssBaseline } from "@mui/material";
import {
  StyledEngineProvider,
  ThemeProvider as MuiThemeProvider,
  createTheme,
  responsiveFontSizes,
} from "@mui/material/styles";
import type { PaletteMode } from "@mui/material";
import { createMaterialDashboardTheme } from "@/theme/materialDashboardTheme";
import { ThemeProvider as TcsDarkThemeProvider } from "@/theme/tcs-dark-theme/src";
import { createTcsDarkMuiTheme } from "@/theme/tcs-dark-theme/createTcsDarkMuiTheme";
import { createHorizonUiMuiTheme } from "@/themes/horizon-ui";
import "@/theme/tcs-dark-theme/src/styles/theme.css";
import "@/themes/horizon-ui/horizon.css";

type Theme = "light" | "material" | "tcs-dark" | "horizon-ui";

type ThemeProviderProps = {
  children: React.ReactNode;
  defaultTheme?: Theme;
  storageKey?: string;
};

type ThemeProviderState = {
  theme: Theme;
  setTheme: (theme: Theme) => void;
};

const initialState: ThemeProviderState = {
  theme: "light",
  setTheme: () => null,
};

const ThemeProviderContext = createContext<ThemeProviderState>(initialState);

export function ThemeProvider({
  children,
  defaultTheme = "light",
  storageKey = "context-craft-theme",
  ...props
}: ThemeProviderProps) {
  const [theme, setThemeState] = useState<Theme>(() => {
    const storedTheme = localStorage.getItem(storageKey);

    // Migrate or discard legacy/removed theme values
    if (storedTheme === "dashboardkit") return "material";
    if (storedTheme === "system") return defaultTheme;
    if (storedTheme === "dark") return "material";
    if (storedTheme === "heroui") return "material";
    if (storedTheme === "google-design") return "material";

    const validThemes: Theme[] = ["light", "material", "tcs-dark", "horizon-ui"];
    if (storedTheme && validThemes.includes(storedTheme as Theme)) {
      return storedTheme as Theme;
    }
    return defaultTheme;
  });

  useLayoutEffect(() => {
    const root = window.document.documentElement;
    const body = window.document.body;

    root.classList.remove(
      "light",
      "dark",
      "material",
      "tcs-dark",
      "horizon-ui",
    );
    body.classList.remove("tcs-dark", "horizon-ui-active");
    body.removeAttribute("data-theme");

    const activeTheme = theme;
    root.classList.add(activeTheme);

    if (activeTheme === "tcs-dark") {
      root.classList.add("dark");
      body.classList.add("tcs-dark");
      body.setAttribute("data-theme", "tcs-dark");
    }

    if (activeTheme === "horizon-ui") {
      body.classList.add("horizon-ui-active");
      body.setAttribute("data-theme", "horizon-ui");
    }
  }, [theme]);

  const value = {
    theme,
    setTheme: (selectedTheme: Theme) => {
      localStorage.setItem(storageKey, selectedTheme);
      setThemeState(selectedTheme);
    },
  };

  const activeTheme = theme;
  const paletteMode: PaletteMode =
    activeTheme === "tcs-dark" ? "dark" : "light";

  const muiTheme = useMemo(() => {
    if (activeTheme === "material") {
      return createMaterialDashboardTheme(paletteMode);
    }

    if (activeTheme === "tcs-dark") {
      return createTcsDarkMuiTheme();
    }

    if (activeTheme === "horizon-ui") {
      return createHorizonUiMuiTheme();
    }

    const base = createTheme({
      palette: {
        mode: paletteMode,
        background:
          paletteMode === "dark"
            ? { default: "#0F172A", paper: "#111827" }
            : { default: "#F8FAFC", paper: "#FFFFFF" },
      },
      typography: {
        fontFamily: 'Inter, "Helvetica Neue", Arial, sans-serif',
        h1: { fontWeight: 600 },
        h2: { fontWeight: 600 },
        h3: { fontWeight: 600 },
        h4: { fontWeight: 600 },
        h5: { fontWeight: 600 },
        h6: { fontWeight: 600 },
      },
      shape: { borderRadius: 12 },
    });

    return responsiveFontSizes(base);
  }, [activeTheme, paletteMode]);

  return (
    <ThemeProviderContext.Provider {...props} value={value}>
      <StyledEngineProvider injectFirst>
        <MuiThemeProvider theme={muiTheme}>
          <CssBaseline />
          {activeTheme === "tcs-dark" ? (
            <TcsDarkThemeProvider>{children}</TcsDarkThemeProvider>
          ) : (
            children
          )}
          {/* horizon-ui CSS class on <html> handles all Horizon UI styling */}
        </MuiThemeProvider>
      </StyledEngineProvider>
    </ThemeProviderContext.Provider>
  );
}

export const useTheme = () => {
  const context = useContext(ThemeProviderContext);

  if (context === undefined)
    throw new Error("useTheme must be used within a ThemeProvider");

  return context;
};
