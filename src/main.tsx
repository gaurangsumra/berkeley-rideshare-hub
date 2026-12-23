import { createRoot } from "react-dom/client";
import "./index.css";
import { resolveDemoMode } from "@/demo/mode";
import { setBackend } from "@/integrations/supabase/client";

const start = async () => {
  // The backend has to be chosen before any screen asks for data.
  if (resolveDemoMode()) {
    const { demoClient } = await import("@/demo/client");
    setBackend(demoClient);
    document.documentElement.style.setProperty("--top-bar", "2.75rem");
  }
  const { default: App } = await import("./App");
  createRoot(document.getElementById("root")!).render(<App />);
};

start();
