import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Check, ListChecks, LogOut, RotateCcw } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { exitDemo, restartDemo } from "./mode";
import { markSeen, useDemoProgress } from "./tasks";

/** The guided steps, used in the bar and on the Events page. */
export const DemoSteps = ({ onNavigate }: { onNavigate?: () => void }) => {
  const { steps } = useDemoProgress();
  return (
    <ul className="space-y-1">
      {steps.map(({ task, done }) => (
        <li key={task.id}>
          <Link
            to={task.to()}
            onClick={onNavigate}
            className="flex items-start gap-3 rounded-lg p-2 transition-colors hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span
              className={cn(
                "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2",
                done ? "border-primary bg-primary text-primary-foreground" : "border-primary/40"
              )}
              aria-hidden="true"
            >
              {done && <Check className="h-3 w-3" strokeWidth={3} />}
            </span>
            <span>
              <span className={cn("block text-sm font-medium", done && "text-muted-foreground line-through")}>
                {task.title}
                {done && <span className="sr-only"> (done)</span>}
              </span>
              <span className="block text-xs text-muted-foreground">{task.detail}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
};

export const DemoBar = () => {
  const { pathname } = useLocation();
  const { completed, total } = useDemoProgress();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (pathname === "/admin") markSeen("admin");
  }, [pathname]);

  return (
    <div
      role="region"
      aria-label="Demo mode"
      className="sticky top-0 z-40 flex h-11 items-center justify-between gap-3 bg-accent px-4 text-accent-foreground"
    >
      <p className="min-w-0 truncate text-sm">
        <strong className="font-semibold">Demo.</strong>{" "}
        <span className="sm:hidden">All made up.</span>
        <span className="hidden sm:inline">Made-up people and rides. Nothing you do here leaves your browser.</span>
      </p>
      <div className="flex shrink-0 items-center gap-1">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger className="flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-accent">
            <ListChecks className="h-4 w-4" aria-hidden="true" />
            Try this
            <span className="tabular-nums opacity-80">
              {completed}/{total}
            </span>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 p-2">
            <DemoSteps onNavigate={() => setOpen(false)} />
            <button
              type="button"
              onClick={restartDemo}
              className="mt-1 flex w-full items-center gap-2 rounded-lg border-t p-2 pt-3 text-left text-xs text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Start the demo again
            </button>
          </PopoverContent>
        </Popover>
        <button
          type="button"
          onClick={() => exitDemo()}
          className="flex h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Exit
        </button>
      </div>
    </div>
  );
};
