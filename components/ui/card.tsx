import { HTMLAttributes } from "react";
import clsx from "clsx";

type CardProps = HTMLAttributes<HTMLDivElement> & {
  variant?: "default" | "mango" | "lime" | "grape";
};

export function Card({ className, variant = "default", ...props }: CardProps) {
  return (
    <div
      className={clsx(
        "rounded-card p-5",
        variant === "default" && "border border-cloud bg-ps-white shadow-sm",
        variant === "mango" && "bg-mango-light",
        variant === "lime" && "bg-lime-light",
        variant === "grape" && "bg-grape-light",
        className,
      )}
      {...props}
    />
  );
}
