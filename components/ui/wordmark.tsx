import clsx from "clsx";

type WordmarkProps = {
  size?: "sm" | "md" | "lg";
  className?: string;
};

export function Wordmark({ size = "md", className }: WordmarkProps) {
  return (
    <span
      className={clsx(
        "font-display font-extrabold tracking-tight text-midnight",
        size === "sm" && "text-base",
        size === "md" && "text-xl",
        size === "lg" && "text-3xl -tracking-[1.5px]",
        className,
      )}
    >
      property<span className="text-mango">scout</span>
    </span>
  );
}
