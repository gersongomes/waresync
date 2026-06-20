import { Link } from "@tanstack/react-router";
import logoMark from "@/assets/waresync-mark.png";
import { cn } from "@/lib/utils";

interface LogoProps {
  className?: string;
  iconClassName?: string;
  textClassName?: string;
  to?: string;
  showText?: boolean;
  iconSize?: number;
}

export function Logo({
  className,
  iconClassName,
  textClassName,
  to = "/",
  showText = true,
  iconSize = 36,
}: LogoProps) {
  return (
    <Link to={to} className={cn("flex items-center gap-2.5 group", className)}>
      <img
        src={logoMark}
        alt="Waresync"
        width={iconSize}
        height={iconSize}
        className={cn(
          "shrink-0 drop-shadow-[0_0_18px_rgba(96,165,250,0.5)] transition-transform group-hover:scale-105",
          iconClassName
        )}
      />
      {showText && (
        <span className={cn("font-bold text-xl tracking-tight", textClassName)}>
          <span className="text-foreground">Ware</span>
          <span className="bg-gradient-primary bg-clip-text text-transparent">sync</span>
        </span>
      )}
    </Link>
  );
}
