import { createContext, useContext, useEffect, useState } from "react";

type LayoutMode = "classic" | "enhanced";

type LayoutPreferenceContextType = {
  layoutMode: LayoutMode;
  setLayoutMode: (mode: LayoutMode) => void;
  toggleLayoutMode: () => void;
};

const LayoutPreferenceContext = createContext<LayoutPreferenceContextType | undefined>(undefined);

export function LayoutPreferenceProvider({ children }: { children: React.ReactNode }) {
  const [layoutMode, setLayoutModeState] = useState<LayoutMode>(() => {
    // V2 (enhanced) is the only supported layout. Migrate any stored 'classic' preference.
    const stored = localStorage.getItem("layout-preference");
    if (stored === "classic") {
      localStorage.setItem("layout-preference", "enhanced");
    }
    return "enhanced";
  });

  useEffect(() => {
    localStorage.setItem("layout-preference", layoutMode);
  }, [layoutMode]);

  const setLayoutMode = (mode: LayoutMode) => {
    setLayoutModeState(mode);
  };

  const toggleLayoutMode = () => {
    setLayoutModeState(current => current === "classic" ? "enhanced" : "classic");
  };

  return (
    <LayoutPreferenceContext.Provider value={{ 
      layoutMode, 
      setLayoutMode, 
      toggleLayoutMode,
    }}>
      {children}
    </LayoutPreferenceContext.Provider>
  );
}

export function useLayoutPreference() {
  const context = useContext(LayoutPreferenceContext);
  if (!context) {
    throw new Error("useLayoutPreference must be used within LayoutPreferenceProvider");
  }
  return context;
}
