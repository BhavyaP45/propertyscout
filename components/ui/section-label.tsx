import { HTMLAttributes } from "react";
import clsx from "clsx";

export function SectionLabel({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={clsx(
        "font-body text-xs font-medium uppercase tracking-[0.15em] text-mist",
        className,
      )}
      {...props}
    />
  );
}
