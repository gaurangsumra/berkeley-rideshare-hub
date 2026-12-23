import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";

const Index = () => {
  const navigate = useNavigate();

  useEffect(() => {
    let settled = false;
    const go = (path: string) => {
      if (settled) return;
      settled = true;
      navigate(path, { replace: true });
    };

    supabase.auth.getSession().then(
      ({ data: { session } }) => go(session ? "/events" : "/auth"),
      () => go("/auth")
    );
    // With an expired session and an unreachable backend, getSession() retries
    // for half a minute. Nobody waits that long on a landing page.
    const giveUp = window.setTimeout(() => go("/auth"), 4000);

    return () => {
      settled = true;
      window.clearTimeout(giveUp);
    };
  }, [navigate]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="animate-pulse text-muted-foreground">Loading...</div>
    </div>
  );
};

export default Index;
