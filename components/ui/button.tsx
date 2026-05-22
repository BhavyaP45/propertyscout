import { ButtonHTMLAttributes } from "react";
import clsx from "clsx";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "outline" | "soft" | "danger";
  size?: "sm" | "md" | "lg";
};

export function Button({ className, variant = "primary", size = "md", ...props }: Props) {
  return (
    <button
      className={clsx(
        "inline-flex items-center justify-center font-body font-semibold transition-all active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-50",
        // Sizes
        size === "sm" && "rounded-btn px-3 py-1.5 text-xs",
        size === "md" && "rounded-btn px-6 py-2.5 text-sm",
        size === "lg" && "rounded-btn px-8 py-3 text-base",
        // Variants
        variant === "primary" && "bg-mango text-white shadow-sm hover:bg-mango-deep",
        variant === "secondary" && "bg-grape text-white shadow-sm hover:bg-grape-deep",
        variant === "ghost" && "border-2 border-grape-pale bg-transparent text-grape hover:bg-grape-light",
        variant === "outline" && "border-2 border-grape-pale bg-transparent text-grape hover:bg-grape-light",
        variant === "soft" && "bg-lime-light text-lime-deep hover:bg-lime-pale",
        variant === "danger" && "bg-rose-600 text-white hover:bg-rose-700",
        className,
      )}
      {...props}
    />
  );
}
