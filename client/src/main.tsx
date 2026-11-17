import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { installAuthFetchInterceptor } from "./lib/authFetchInterceptor";

// Global 401 → force re-login, for every backend call (React Query, services,
// and raw fetch in feature pages alike).
installAuthFetchInterceptor();

createRoot(document.getElementById("root")!).render(<App />);
