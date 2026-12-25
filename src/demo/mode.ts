// Demo mode is a property of the browser tab. It is decided before React
// renders (see main.tsx) and never changes without a full page load, so the
// rest of the app can treat isDemoMode() as a constant.

const FLAG = "br-demo";
export const DEMO_STORE_KEY = "br-demo-store";

// sessionStorage throws in some privacy modes; fall back to this tab's memory.
let memoryFlag = false;

const read = (): boolean => {
  try {
    return sessionStorage.getItem(FLAG) === "1";
  } catch {
    return memoryFlag;
  }
};

const write = (on: boolean) => {
  memoryFlag = on;
  try {
    if (on) {
      sessionStorage.setItem(FLAG, "1");
    } else {
      sessionStorage.removeItem(FLAG);
      sessionStorage.removeItem(DEMO_STORE_KEY);
    }
  } catch {
    // memoryFlag already holds the answer
  }
};

let demo = false;

/** Runs once, before the app renders. Handles /demo and leaves demo mode for
 *  links that only make sense against the live app. */
export function resolveDemoMode(): boolean {
  const { pathname, search, hash } = window.location;
  if (pathname.replace(/\/+$/, "") === "/demo") {
    write(true);
    window.history.replaceState(null, "", "/events");
  } else if (new URLSearchParams(search).has("invite") || hash.includes("access_token")) {
    write(false);
  }
  demo = read();
  return demo;
}

export const isDemoMode = (): boolean => demo;

export function exitDemo(to = "/auth") {
  write(false);
  window.location.assign(to);
}

export function restartDemo() {
  try {
    sessionStorage.removeItem(DEMO_STORE_KEY);
  } catch {
    // nothing stored, nothing to clear
  }
  window.location.assign("/demo");
}
