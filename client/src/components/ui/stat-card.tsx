import { Card, CardContent } from "@/components/ui/card";
import { useTheme } from "@/components/ui/theme-provider";
import { cn } from "@/lib/utils";
import { LucideIcon } from "lucide-react";

type ColorVariant = "purple" | "blue" | "green" | "orange" | "red" | "indigo" | "teal" | "pink";

type ColorStyles = {
  background: string;
  iconBg: string;
  iconColor: string;
  textColor: string;
  mutedColor: string;
  shadow?: string;
  border?: string;
};

interface StatCardProps {
  title: string;
  value: string | number;
  description?: string;
  trend?: string;
  icon: LucideIcon;
  className?: string;
  onClick?: () => void;
  colorVariant?: ColorVariant;
}

export function StatCard({
  title,
  value,
  description,
  trend,
  icon: Icon,
  className,
  onClick,
  colorVariant = "purple",
}: StatCardProps) {
  const { theme } = useTheme();
  const isMaterial = theme === "material";
  const isTcsDark = theme === "tcs-dark";
  const isTcsTheme = isTcsDark;
  const isHorizonUi = theme === "horizon-ui";

  const defaultColorVariants: Record<ColorVariant, ColorStyles> = {
    purple: {
      background: "bg-gradient-to-br from-purple-100 to-purple-200",
      iconBg: "bg-purple-500/15",
      iconColor: "text-purple-600",
      textColor: "text-gray-700",
      mutedColor: "text-gray-600",
      border: "border-transparent",
    },
    blue: {
      background: "bg-gradient-to-br from-blue-100 to-blue-200",
      iconBg: "bg-blue-500/15",
      iconColor: "text-blue-600",
      textColor: "text-gray-700",
      mutedColor: "text-gray-600",
      border: "border-transparent",
    },
    green: {
      background: "bg-gradient-to-br from-green-100 to-green-200",
      iconBg: "bg-green-500/15",
      iconColor: "text-green-600",
      textColor: "text-gray-700",
      mutedColor: "text-gray-600",
      border: "border-transparent",
    },
    orange: {
      background: "bg-gradient-to-br from-orange-100 to-orange-200",
      iconBg: "bg-orange-500/15",
      iconColor: "text-orange-600",
      textColor: "text-gray-700",
      mutedColor: "text-gray-600",
      border: "border-transparent",
    },
    red: {
      background: "bg-gradient-to-br from-red-100 to-red-200",
      iconBg: "bg-red-500/15",
      iconColor: "text-red-600",
      textColor: "text-gray-700",
      mutedColor: "text-gray-600",
      border: "border-transparent",
    },
    indigo: {
      background: "bg-gradient-to-br from-indigo-100 to-indigo-200",
      iconBg: "bg-indigo-500/15",
      iconColor: "text-indigo-600",
      textColor: "text-gray-700",
      mutedColor: "text-gray-600",
      border: "border-transparent",
    },
    teal: {
      background: "bg-gradient-to-br from-teal-100 to-teal-200",
      iconBg: "bg-teal-500/15",
      iconColor: "text-teal-600",
      textColor: "text-gray-700",
      mutedColor: "text-gray-600",
      border: "border-transparent",
    },
    pink: {
      background: "bg-gradient-to-br from-pink-100 to-pink-200",
      iconBg: "bg-pink-500/15",
      iconColor: "text-pink-600",
      textColor: "text-gray-700",
      mutedColor: "text-gray-600",
      border: "border-transparent",
    },
  };

  const materialColorVariants: Record<ColorVariant, ColorStyles> = {
    purple: {
      background: "bg-[#ede7ff]",
      iconBg: "bg-[#a855f7]/20",
      iconColor: "text-[#7c3aed]",
      textColor: "text-slate-900",
      mutedColor: "text-slate-600",
      shadow: "shadow-[0px_18px_38px_rgba(124,58,237,0.18)]",
      border: "border-transparent",
    },
    blue: {
      background: "bg-[#dbe8ff]",
      iconBg: "bg-[#3b82f6]/20",
      iconColor: "text-[#2563eb]",
      textColor: "text-slate-900",
      mutedColor: "text-slate-600",
      shadow: "shadow-[0px_18px_38px_rgba(37,99,235,0.14)]",
      border: "border-transparent",
    },
    green: {
      background: "bg-[#dcf5e7]",
      iconBg: "bg-[#22c55e]/20",
      iconColor: "text-[#16a34a]",
      textColor: "text-slate-900",
      mutedColor: "text-slate-600",
      shadow: "shadow-[0px_18px_38px_rgba(22,163,74,0.12)]",
      border: "border-transparent",
    },
    orange: {
      background: "bg-[#ffe3cc]",
      iconBg: "bg-[#f97316]/20",
      iconColor: "text-[#ea580c]",
      textColor: "text-slate-900",
      mutedColor: "text-slate-600",
      shadow: "shadow-[0px_18px_38px_rgba(234,88,12,0.14)]",
      border: "border-transparent",
    },
    red: {
      background: "bg-[#ffd9dd]",
      iconBg: "bg-[#ef4444]/20",
      iconColor: "text-[#dc2626]",
      textColor: "text-slate-900",
      mutedColor: "text-slate-600",
      shadow: "shadow-[0px_18px_38px_rgba(220,38,38,0.14)]",
      border: "border-transparent",
    },
    indigo: {
      background: "bg-[#dfe3ff]",
      iconBg: "bg-[#6366f1]/20",
      iconColor: "text-[#4f46e5]",
      textColor: "text-slate-900",
      mutedColor: "text-slate-600",
      shadow: "shadow-[0px_18px_38px_rgba(79,70,229,0.18)]",
      border: "border-transparent",
    },
    teal: {
      background: "bg-[#d6f4f1]",
      iconBg: "bg-[#14b8a6]/20",
      iconColor: "text-[#0d9488]",
      textColor: "text-slate-900",
      mutedColor: "text-slate-600",
      shadow: "shadow-[0px_18px_38px_rgba(13,148,136,0.14)]",
      border: "border-transparent",
    },
    pink: {
      background: "bg-[#ffd8ec]",
      iconBg: "bg-[#ec4899]/20",
      iconColor: "text-[#db2777]",
      textColor: "text-slate-900",
      mutedColor: "text-slate-600",
      shadow: "shadow-[0px_18px_38px_rgba(219,39,119,0.16)]",
      border: "border-transparent",
    },
  };

  const tcsColorVariants: Record<ColorVariant, ColorStyles> = {
    purple: {
      background: "bg-[var(--tcs-color-surface)]",
      iconBg: "bg-[rgba(36,105,188,0.15)]",
      iconColor: "text-[#60a5fa]",
      textColor: "text-[var(--tcs-color-text-primary)]",
      mutedColor: "text-[var(--tcs-color-text-secondary)]",
      border: "border-[var(--tcs-color-divider)]",
    },
    blue: {
      background: "bg-[var(--tcs-color-surface)]",
      iconBg: "bg-[rgba(36,105,188,0.18)]",
      iconColor: "text-[#3b82f6]",
      textColor: "text-[var(--tcs-color-text-primary)]",
      mutedColor: "text-[var(--tcs-color-text-secondary)]",
      border: "border-[var(--tcs-color-divider)]",
    },
    green: {
      background: "bg-[var(--tcs-color-surface)]",
      iconBg: "bg-[rgba(33,178,75,0.15)]",
      iconColor: "text-[#21b24b]",
      textColor: "text-[var(--tcs-color-text-primary)]",
      mutedColor: "text-[var(--tcs-color-text-secondary)]",
      border: "border-[var(--tcs-color-divider)]",
    },
    orange: {
      background: "bg-[var(--tcs-color-surface)]",
      iconBg: "bg-[rgba(237,110,36,0.18)]",
      iconColor: "text-[#ed6e24]",
      textColor: "text-[var(--tcs-color-text-primary)]",
      mutedColor: "text-[var(--tcs-color-text-secondary)]",
      border: "border-[var(--tcs-color-divider)]",
    },
    red: {
      background: "bg-[var(--tcs-color-surface)]",
      iconBg: "bg-[rgba(228,0,43,0.15)]",
      iconColor: "text-[#fb7185]",
      textColor: "text-[var(--tcs-color-text-primary)]",
      mutedColor: "text-[var(--tcs-color-text-secondary)]",
      border: "border-[var(--tcs-color-divider)]",
    },
    indigo: {
      background: "bg-[var(--tcs-color-surface)]",
      iconBg: "bg-[rgba(36,105,188,0.18)]",
      iconColor: "text-[#60a5fa]",
      textColor: "text-[var(--tcs-color-text-primary)]",
      mutedColor: "text-[var(--tcs-color-text-secondary)]",
      border: "border-[var(--tcs-color-divider)]",
    },
    teal: {
      background: "bg-[var(--tcs-color-surface)]",
      iconBg: "bg-[rgba(33,178,75,0.12)]",
      iconColor: "text-[#34d399]",
      textColor: "text-[var(--tcs-color-text-primary)]",
      mutedColor: "text-[var(--tcs-color-text-secondary)]",
      border: "border-[var(--tcs-color-divider)]",
    },
    pink: {
      background: "bg-[var(--tcs-color-surface)]",
      iconBg: "bg-[rgba(228,0,43,0.12)]",
      iconColor: "text-[#fb7185]",
      textColor: "text-[var(--tcs-color-text-primary)]",
      mutedColor: "text-[var(--tcs-color-text-secondary)]",
      border: "border-[var(--tcs-color-divider)]",
    },
  };

  const horizonColorVariants: Record<ColorVariant, ColorStyles> = {
    purple: {
      background: "bg-white",
      iconBg: "bg-[rgba(67,24,255,0.10)]",
      iconColor: "text-[#4318FF]",
      textColor: "text-[#2B3674]",
      mutedColor: "text-[#A3AED0]",
      shadow: "shadow-[0px_18px_40px_rgba(112,144,176,0.12)]",
      border: "border-[#E0E5F2]",
    },
    blue: {
      background: "bg-white",
      iconBg: "bg-[rgba(67,24,255,0.08)]",
      iconColor: "text-[#4318FF]",
      textColor: "text-[#2B3674]",
      mutedColor: "text-[#A3AED0]",
      shadow: "shadow-[0px_18px_40px_rgba(112,144,176,0.12)]",
      border: "border-[#E0E5F2]",
    },
    green: {
      background: "bg-white",
      iconBg: "bg-[rgba(5,205,68,0.10)]",
      iconColor: "text-[#05CD44]",
      textColor: "text-[#2B3674]",
      mutedColor: "text-[#A3AED0]",
      shadow: "shadow-[0px_18px_40px_rgba(112,144,176,0.12)]",
      border: "border-[#E0E5F2]",
    },
    orange: {
      background: "bg-white",
      iconBg: "bg-[rgba(255,163,75,0.12)]",
      iconColor: "text-[#FF8C00]",
      textColor: "text-[#2B3674]",
      mutedColor: "text-[#A3AED0]",
      shadow: "shadow-[0px_18px_40px_rgba(112,144,176,0.12)]",
      border: "border-[#E0E5F2]",
    },
    red: {
      background: "bg-white",
      iconBg: "bg-[rgba(238,93,80,0.10)]",
      iconColor: "text-[#EE5D50]",
      textColor: "text-[#2B3674]",
      mutedColor: "text-[#A3AED0]",
      shadow: "shadow-[0px_18px_40px_rgba(112,144,176,0.12)]",
      border: "border-[#E0E5F2]",
    },
    indigo: {
      background: "bg-white",
      iconBg: "bg-[rgba(67,24,255,0.08)]",
      iconColor: "text-[#4318FF]",
      textColor: "text-[#2B3674]",
      mutedColor: "text-[#A3AED0]",
      shadow: "shadow-[0px_18px_40px_rgba(112,144,176,0.12)]",
      border: "border-[#E0E5F2]",
    },
    teal: {
      background: "bg-white",
      iconBg: "bg-[rgba(14,184,166,0.10)]",
      iconColor: "text-[#0EA5E9]",
      textColor: "text-[#2B3674]",
      mutedColor: "text-[#A3AED0]",
      shadow: "shadow-[0px_18px_40px_rgba(112,144,176,0.12)]",
      border: "border-[#E0E5F2]",
    },
    pink: {
      background: "bg-white",
      iconBg: "bg-[rgba(134,140,255,0.10)]",
      iconColor: "text-[#868CFF]",
      textColor: "text-[#2B3674]",
      mutedColor: "text-[#A3AED0]",
      shadow: "shadow-[0px_18px_40px_rgba(112,144,176,0.12)]",
      border: "border-[#E0E5F2]",
    },
  };

  const palette = isMaterial
    ? materialColorVariants
    : isTcsTheme
      ? tcsColorVariants
      : isHorizonUi
        ? horizonColorVariants
        : defaultColorVariants;
  const colors = palette[colorVariant];

  return (
    <Card
      className={cn(
        "stat-card relative overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:scale-[1.02]",
        isHorizonUi ? "border" : "border-0",
        colors.background,
        colors.shadow,
        colors.border,
        isMaterial && "material backdrop-blur-[1.5px]",
        isTcsDark && "tcs-dark",
        isTcsTheme && "text-[var(--tcs-color-text-primary)] border border-transparent backdrop-blur",
        onClick && "cursor-pointer",
        className
      )}
      data-testid="stat-card"
      onClick={onClick}
    >
      <CardContent className="p-6">
        <div className="flex items-center mb-4">
          <div className={cn("p-3 rounded-lg", colors.iconBg)}>
            <Icon className={cn("w-6 h-6", colors.iconColor)} />
          </div>
        </div>
        <h3 className={cn("text-sm font-medium mb-1", colors.mutedColor)} data-testid="stat-title">
          {title}
        </h3>
        <div className={cn("text-3xl font-semibold tracking-tight", colors.textColor)} data-testid="stat-value">
          {value}
        </div>
        {description && (
          <p className={cn("text-sm mt-2", colors.mutedColor)} data-testid="stat-description">
            {description}
          </p>
        )}
        {trend && (
          <p
            className={cn(
              "text-sm font-medium mt-2",
              isTcsTheme ? "text-[var(--tcs-color-text-secondary)]" : "text-muted-foreground"
            )}
            data-testid="stat-trend"
          >
            {trend}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
