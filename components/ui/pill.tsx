import { HTMLAttributes } from "react";
import clsx from "clsx";

type PillProps = HTMLAttributes<HTMLDivElement> & {
  variant: "strength" | "weakness";
};

/**
 * Strength/weakness pill matching the extension sidebar style.
 * Pass children as the text content.
 */
export function Pill({ variant, className, children, ...props }: PillProps) {
  return (
    <div
      className={clsx(
        "inline-flex items-center gap-1.5 rounded-pill px-2.5 py-1 font-body text-[11px] font-semibold",
        variant === "strength" && "bg-lime-light text-lime-deep",
        variant === "weakness" && "bg-mango-light text-mango-deep",
        className,
      )}
      {...props}
    >
      {variant === "strength" ? (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12l5 5l10-10" />
        </svg>
      ) : (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 9v4" />
          <path d="M10.363 3.591l-8.106 13.534a1.914 1.914 0 001.636 2.871h16.214a1.914 1.914 0 001.636-2.87l-8.106-13.536a1.914 1.914 0 00-3.274 0z" />
          <path d="M12 16h.01" />
        </svg>
      )}
      <span>{children}</span>
    </div>
  );
}
