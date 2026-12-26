"use client";

import { useFormStatus } from "react-dom";

/** A form button that shows it is working and cannot be tapped twice meanwhile. */
export function SubmitButton({ children, pendingText, className = "btn", disabled = false }: { children: React.ReactNode; pendingText: string; className?: string; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className={className} type="submit" disabled={pending || disabled} aria-busy={pending}>
      {pending ? pendingText : children}
    </button>
  );
}
