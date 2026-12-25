import { useEffect, useState } from "react";
import { isBackendReachable } from "@/integrations/supabase/client";

/** Says so when the live database is down, instead of loading forever. */
export const BackendNotice = () => {
  const [down, setDown] = useState(false);

  useEffect(() => {
    let current = true;
    isBackendReachable().then((ok) => current && setDown(!ok));
    return () => {
      current = false;
    };
  }, []);

  if (!down) return null;
  return (
    <div role="status" className="relative z-50 bg-accent px-4 py-2 text-center text-sm text-accent-foreground">
      Sign-in and live rides are offline right now.{" "}
      <a href="/demo" className="font-semibold underline underline-offset-2">
        The demo still works
      </a>
    </div>
  );
};
