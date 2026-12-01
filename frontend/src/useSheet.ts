import { useEffect, useRef } from "react";

// For every sheet (modal): Escape closes it, focus moves into it, and focus goes back to what opened it.
// The backdrop tap is handled by the sheet's .sheet-backdrop onClick.
export function useSheet(onClose: () => void) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const pick = (sel: string) => ref.current?.querySelector<HTMLElement>(sel);
    (pick("input:checked") ?? pick("input:not(:disabled)"))?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus();
    };
  }, []);
  return ref;
}
