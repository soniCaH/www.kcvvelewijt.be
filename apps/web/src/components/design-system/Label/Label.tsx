"use client";

/**
 * Label — Phase 2.A.4 form atom (Direction C — paper-card emphasis).
 *
 * Bold ink label above a field. Required state appends a `*` in
 * `--color-alert`. Optional state appends a mono-caps "OPTIONEEL" pill
 * (`border border-ink/30 px-1.5 py-0.5 text-label-sm`,
 * sharp corners). `required` and `optional` are mutually exclusive —
 * `required` wins if both are passed.
 */

import type { LabelHTMLAttributes, Ref } from "react";
import { cn } from "@/lib/utils/cn";

export interface LabelProps extends LabelHTMLAttributes<HTMLLabelElement> {
  /** React 19: `ref` is a prop; no `forwardRef`. */
  ref?: Ref<HTMLLabelElement>;
  /** Append a red `*` to mark the associated field as required. */
  required?: boolean;
  /** Append an "OPTIONEEL" mono-caps pill — ignored when `required`. */
  optional?: boolean;
  className?: string;
}

export const Label = ({
  required = false,
  optional = false,
  className,
  children,
  ref,
  ...props
}: LabelProps) => {
  return (
    <label
      ref={ref}
      className={cn("text-ink mb-2 block text-sm font-semibold", className)}
      {...props}
    >
      {children}
      {required && (
        <span className="text-alert ml-1" aria-hidden="true">
          *
        </span>
      )}
      {!required && optional && (
        <span
          className={cn(
            "border-ink/30 text-ink/60 ml-2 inline-block border px-1.5 py-0.5",
            "text-label-sm align-middle font-mono uppercase",
          )}
          aria-hidden="true"
        >
          Optioneel
        </span>
      )}
    </label>
  );
};
