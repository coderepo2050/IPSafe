import { Sun, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTheme } from "@/components/ui/theme-provider";
import { cn } from "@/lib/utils";

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="h-8 w-8 px-0" data-testid="theme-toggle">
          <Sun className="h-[1.2rem] w-[1.2rem]" />
          <span className="sr-only">Toggle theme</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="z-[1100]">
        <DropdownMenuItem
          onClick={() => setTheme("light")}
          data-testid="theme-light"
          className={cn(
            "flex items-center justify-between relative",
            theme === "light" && "bg-accent text-accent-foreground font-medium"
          )}
        >
          <span className="flex items-center gap-2">
            <Sun className="h-4 w-4" />
            Light
          </span>
          {theme === "light" && <Check className="h-4 w-4" />}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setTheme("material")}
          data-testid="theme-material"
          className={cn(
            "flex items-center justify-between relative",
            theme === "material" && "bg-accent text-accent-foreground font-medium"
          )}
        >
          <span className="flex items-center gap-2">
            <div className="h-4 w-4 rounded-full bg-gradient-to-r from-blue-500 to-purple-600"></div>
            Material UI
          </span>
          {theme === "material" && <Check className="h-4 w-4" />}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setTheme("tcs-dark")}
          data-testid="theme-tcs-dark"
          className={cn(
            "flex items-center justify-between relative",
            theme === "tcs-dark" && "bg-accent text-accent-foreground font-medium"
          )}
        >
          <span className="flex items-center gap-2">
            <div className="h-4 w-4 rounded bg-gradient-to-r from-blue-600 to-cyan-500"></div>
            TCS Dark
          </span>
          {theme === "tcs-dark" && <Check className="h-4 w-4" />}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setTheme("horizon-ui")}
          data-testid="theme-horizon-ui"
          className={cn(
            "flex items-center justify-between relative",
            theme === "horizon-ui" && "bg-accent text-accent-foreground font-medium"
          )}
        >
          <span className="flex items-center gap-2">
            <div className="h-4 w-4 rounded-full bg-gradient-to-r from-[#4318FF] to-[#868CFF]"></div>
            Light Horizon UI
          </span>
          {theme === "horizon-ui" && <Check className="h-4 w-4" />}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
