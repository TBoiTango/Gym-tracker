// A form button that disables itself and says so while the form is saving.
"use client";
import { useFormStatus } from "react-dom";

export default function SubmitButton({ pending: busyLabel, className, children }: {
  pending: string; className?: string; children: React.ReactNode;
}) {
  const { pending } = useFormStatus();
  return <button disabled={pending} className={className}>{pending ? busyLabel : children}</button>;
}
