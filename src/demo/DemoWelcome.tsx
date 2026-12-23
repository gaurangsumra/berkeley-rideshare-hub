import { useState } from "react";
import { X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DemoSteps } from "./DemoBar";
import { hasSeen, markSeen } from "./tasks";
import { VISITOR_NAME } from "./seed";

/** First thing a visitor reads: who they are here and what is worth trying. */
export const DemoWelcome = () => {
  const [open, setOpen] = useState(() => !hasSeen("welcome"));
  if (!open) return null;

  return (
    <Card className="mb-6 border-accent">
      <CardContent className="p-5">
        <div className="mb-3 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-primary">You're {VISITOR_NAME}, a made-up MBA student</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Berkeley students use this site to share rides to off-campus events. Six things show how it works.
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="-mr-2 -mt-2 shrink-0"
            aria-label="Hide this card"
            onClick={() => {
              markSeen("welcome");
              setOpen(false);
            }}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="sm:[&>ul]:grid sm:[&>ul]:grid-cols-2 sm:[&>ul]:gap-x-4 sm:[&>ul]:space-y-0">
          <DemoSteps />
        </div>
      </CardContent>
    </Card>
  );
};
