import { HTMLAttributes } from "react";
import clsx from "clsx";

type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  variant?: "mango" | "lime" | "grape" | "mist";
};

export function Badge({ className, variant = "mist", ...props }: BadgeProps) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-pill px-2.5 py-0.5 font-body text-[11px] font-semibold",
        variant === "mango" && "bg-mango-light text-mango-deep",
        variant === "lime" && "bg-lime-light text-lime-deep",
        variant === "grape" && "bg-grape-light text-grape-deep",
        variant === "mist" && "bg-cloud text-ps-slate",
        className,
      )}
      {...props}
    />
  );
}
