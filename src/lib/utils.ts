import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** The message inside anything that was thrown, database errors included. */
export const errorMessage = (error: unknown, fallback: string): string => {
  const message = (error as { message?: string } | null)?.message;
  if (message?.startsWith("Rate limit exceeded")) return "That's a lot in a short time. Try again in an hour.";
  return message || fallback;
};

export function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: NodeJS.Timeout | null = null;
  
  return function executedFunction(...args: Parameters<T>) {
    const later = () => {
      timeout = null;
      func(...args);
    };
    
    if (timeout) {
      clearTimeout(timeout);
    }
    timeout = setTimeout(later, wait);
  };
}
