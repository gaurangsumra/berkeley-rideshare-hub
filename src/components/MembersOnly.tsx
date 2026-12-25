import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Navigate, Outlet } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { isBerkeleyEmail } from "@/lib/community";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Access =
  | { kind: "checking" | "signed-out" | "no-photo" | "failed" }
  | { kind: "outsider"; email: string }
  | { kind: "member"; userId: string; isBerkeley: boolean };

const Member = createContext<{ userId: string; isBerkeley: boolean } | null>(null);

/** Who is signed in. Only valid on pages inside <MembersOnly>. */
export const useMember = () => {
  const member = useContext(Member);
  if (!member) throw new Error("useMember() was used outside <MembersOnly>");
  return member;
};

const check = async (session: Session | null): Promise<Access> => {
  if (!session) return { kind: "signed-out" };
  const { id, email } = session.user;

  const isBerkeley = isBerkeleyEmail(email);

  if (!isBerkeley) {
    // Guests get in through a ride they were invited to, and see only that ride.
    const { data, error } = await supabase.from("ride_members").select("ride_id").eq("user_id", id).limit(1);
    if (error) return { kind: "failed" };
    if (data.length === 0) return { kind: "outsider", email: email ?? "" };
  }

  const { data: profile, error } = await supabase.from("profiles").select("photo").eq("id", id).maybeSingle();
  if (error) return { kind: "failed" };
  return profile?.photo ? { kind: "member", userId: id, isBerkeley } : { kind: "no-photo" };
};

const Message = ({ title, text, children }: { title: string; text: string; children: React.ReactNode }) => (
  <main className="flex min-h-screen items-center justify-center bg-background p-4">
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription className="text-base">{text}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">{children}</CardContent>
    </Card>
  </main>
);

/** Wraps every page that needs an account. */
export const MembersOnly = () => {
  const [access, setAccess] = useState<Access>({ kind: "checking" });

  const recheck = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    setAccess(await check(data.session));
  }, []);

  useEffect(() => {
    recheck();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") setAccess({ kind: "signed-out" });
    });
    return () => data.subscription.unsubscribe();
  }, [recheck]);

  switch (access.kind) {
    case "member":
      return (
        <Member.Provider value={access}>
          <Outlet />
        </Member.Provider>
      );
    case "signed-out":
      return <Navigate to="/auth" replace />;
    case "no-photo":
      return <Navigate to="/onboarding" replace />;
    case "outsider":
      return (
        <Message
          title="This account can't see live rides"
          text={`You're signed in as ${access.email}. Live rides are open to berkeley.edu accounts, and to guests who open an invite link from a rider.`}
        >
          <Button asChild>
            <a href="/demo">Try the demo</a>
          </Button>
          <Button variant="outline" onClick={() => supabase.auth.signOut()}>
            Use another account
          </Button>
        </Message>
      );
    case "failed":
      return (
        <Message title="Your account didn't load" text="The connection dropped or the server is busy. Your rides are safe.">
          <Button
            onClick={() => {
              setAccess({ kind: "checking" });
              recheck();
            }}
          >
            Try again
          </Button>
        </Message>
      );
    default:
      return (
        <div className="flex min-h-screen items-center justify-center bg-background">
          <div className="animate-pulse text-muted-foreground">Loading...</div>
        </div>
      );
  }
};

/** Browsing all events is for students. Guests go to the ride they joined. */
export const BerkeleyOnly = () => (useMember().isBerkeley ? <Outlet /> : <Navigate to="/my-rides" replace />);
