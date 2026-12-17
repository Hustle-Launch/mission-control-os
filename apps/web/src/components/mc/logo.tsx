import { cn } from "cnfast";

export function LaunchKeyhole({
  className,
  sky,
  decorative,
}: {
  className?: string;
  sky?: boolean;
  decorative?: boolean;
}) {
  return (
    <img
      src={sky ? "/brand/launch-keyhole-sky.svg" : "/brand/launch-keyhole.svg"}
      alt={decorative ? "" : "Mission Control"}
      aria-hidden={decorative ? "true" : undefined}
      width={44}
      height={44}
      className={cn("size-10", className)}
    />
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "font-[max] font-black tracking-wide text-[var(--color-mocha-text)]",
        className,
      )}
      style={{ fontWeight: 900 }}
    >
      Mission Control
    </span>
  );
}

export function LogoLockup({
  className,
  sky,
  size = "md",
}: {
  className?: string;
  sky?: boolean;
  size?: "sm" | "md";
}) {
  if (size === "sm") {
    return (
      <div className={cn("inline-flex items-center gap-2 shrink-0", className)}>
        <LaunchKeyhole sky={sky} decorative className="size-[26px] sm:size-[30px] shrink-0" />
        <Wordmark className="text-[15px] sm:text-[17px] leading-none whitespace-nowrap" />
      </div>
    );
  }
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <LaunchKeyhole sky={sky} decorative className="size-11" />
      <Wordmark className="text-xl" />
    </div>
  );
}
