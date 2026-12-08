"use client";

/**
 * Select — Phase 2.A.4 form atom (Direction C — paper-card emphasis).
 *
 * Native `<select>` styled with the eight-state field chrome from
 * `_internal/fieldChrome.ts` plus a Phosphor `CaretDown` (fill) chevron
 * absolutely positioned inside the press wrapper so the chevron travels
 * with the surface on hover/focus translate.
 *
 * The native dropdown menu cannot be styled (OS-rendered) — that's
 * deferred to a future combobox primitive (Phase 5).
 */

import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type SelectHTMLAttributes,
} from "react";
import { AlertBadge } from "@/components/design-system/Alert";
import { CaretDown } from "@/lib/icons.redesign";
import { cn } from "@/lib/utils/cn";
import { FieldHint } from "../_internal/FieldHint";
import { fieldChrome } from "../_internal/fieldChrome";

export type SelectSize = "sm" | "md" | "lg";

const sizeClasses: Record<SelectSize, string> = {
  sm: "h-8 pl-3 pr-9 text-sm",
  md: "h-10 pl-4 pr-11 text-base",
  lg: "h-12 pl-5 pr-13 text-lg",
};

const iconPosition: Record<SelectSize, string> = {
  sm: "right-2.5",
  md: "right-3",
  lg: "right-4",
};

const iconPx: Record<SelectSize, number> = { sm: 14, md: 16, lg: 18 };

export interface SelectProps extends Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  "size"
> {
  /** @default 'md' */
  size?: SelectSize;
  /** Error message — flips chrome to alert and renders an `<AlertBadge>` below. */
  error?: string;
  /** Hint text rendered below when no error. */
  hint?: string;
  /** Placeholder option text — rendered as the first option, disabled unless `clearable`. */
  placeholder?: string;
  /**
   * Keep the placeholder option selectable, so a pick can be taken back to "not given" (an optional
   * field). Off by default: a required field's placeholder is disabled.
   */
  clearable?: boolean;
  className?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  function Select(
    {
      size = "md",
      error,
      hint,
      placeholder,
      clearable,
      className,
      disabled,
      children,
      value,
      defaultValue,
      onChange,
      ...props
    },
    ref,
  ) {
    const helperId = useId();
    const hasHelper = !!(error || hint);

    // An uncontrolled select follows its real selection (a pick, a form reset), so the placeholder look
    // does not stay on the `defaultValue` it started with.
    const node = useRef<HTMLSelectElement | null>(null);
    const [uncontrolledEmpty, setUncontrolledEmpty] = useState(
      String(defaultValue ?? "") === "",
    );
    const setRefs = (element: HTMLSelectElement | null) => {
      node.current = element;
      if (typeof ref === "function") ref(element);
      else if (ref) ref.current = element;
    };
    useEffect(() => {
      const form = node.current?.form;
      if (!form) return;
      // `reset` fires before the controls are reset: read the select once it has been.
      const afterReset = () =>
        setTimeout(() => setUncontrolledEmpty(node.current?.value === ""), 0);
      form.addEventListener("reset", afterReset);
      return () => form.removeEventListener("reset", afterReset);
    }, []);
    const isPlaceholder =
      !!placeholder && (value === undefined ? uncontrolledEmpty : value === "");

    return (
      <div className="w-full">
        <div className="relative">
          <select
            ref={setRefs}
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            aria-describedby={hasHelper ? helperId : undefined}
            value={value}
            defaultValue={
              defaultValue ??
              (value === undefined && placeholder ? "" : undefined)
            }
            data-placeholder={isPlaceholder ? "true" : undefined}
            onChange={(event: ChangeEvent<HTMLSelectElement>) => {
              setUncontrolledEmpty(event.target.value === "");
              onChange?.(event);
            }}
            className={cn(
              fieldChrome(!!error),
              "cursor-pointer appearance-none pr-10",
              // Placeholder text dim; the options of the open list stay full ink
              "[&[data-placeholder=true]]:text-ink/40 [&[data-placeholder=true]>option]:text-ink",
              sizeClasses[size],
              className,
            )}
            {...props}
          >
            {placeholder && (
              <option value="" disabled={!clearable}>
                {placeholder}
              </option>
            )}
            {children}
          </select>

          <div
            className={cn(
              "text-ink pointer-events-none absolute top-1/2 -translate-y-1/2",
              iconPosition[size],
            )}
          >
            <CaretDown size={iconPx[size]} aria-hidden="true" />
          </div>
        </div>

        {error && (
          <AlertBadge variant="error" size="sm" id={helperId} className="mt-2">
            {error}
          </AlertBadge>
        )}
        {!error && hint && <FieldHint id={helperId}>{hint}</FieldHint>}
      </div>
    );
  },
);
