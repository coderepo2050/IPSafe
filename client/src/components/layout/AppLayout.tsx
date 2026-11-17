import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { cn } from "@/lib/utils";
import { BRAND } from "@/config/branding";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { useToast } from "@/hooks/use-toast";
import { useTheme } from "@/components/ui/theme-provider";
import { useLayoutPreference } from "@/hooks/use-layout-preference";
import { IconBadge } from "@/components/ui/icon-badge";
import type { LucideIcon } from "@/lib/icons";
import {
  IconDashboard,
  IconDatabase,
  IconDocument,
  IconWorkflow,
  IconAgent,
  IconRefresh,
  IconMenu,
  IconChunk,
  IconBrain,
  IconNetwork,
  IconDownload,
  IconActivity,
  IconFolder,
  IconSettings,
  IconChevronDown,
  IconChevronRight,
  IconChart,
  IconUsers,
  IconLink2,
  IconChat,
  IconSecurity,
  IconCheck,
  IconPipeline,
  IconList,
  IconAdd,
  IconTest,
  IconReport,
  IconSitemap,
  IconHelp,
  IconCosting,
  IconTag,
} from "@/lib/icons";
import { Maximize, Minimize } from "lucide-react";
import {
  Header as TcsHeader,
  Footer as TcsFooter,
} from "@/theme/tcs-dark-theme/src";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { useAuth } from "@/contexts/AuthContext";
import { useCapabilities } from "@/contexts/CapabilitiesContext";
import { useChatMode } from "@/hooks/useChatUser";
import { logout as logoutRequest } from "@/services/authService";
import { canAccessNavGroup, hasRole } from "@/utils/roleUtils";
import type { Role } from "@/types/auth";
import { HeaderUserMenu } from "@/components/auth/HeaderUserMenu";
import { ChangePasswordDialog } from "@/components/auth/ChangePasswordDialog";
import { PrivacyFooter } from "@/components/layout/PrivacyFooter";

interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
  hidden?: boolean;
  /** Only these roles see the item (the group may be wider). UX only. */
  roles?: Role[];
}

// Static files served by Express (e.g. /sitemap.html) are not client routes —
// wouter's <Link> would pushState and land on the SPA's 404, so render a real
// anchor that triggers a full page load instead.
function NavLink({ href, ...rest }: React.ComponentProps<"a"> & { href: string }) {
  return href.endsWith(".html") ? <a href={href} {...rest} /> : <Link href={href} {...rest} />;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

interface AppLayoutProps {
  children: React.ReactNode;
  fullBleed?: boolean;
}

export default function AppLayout({ children, fullBleed }: AppLayoutProps) {
  const [location, setLocation] = useLocation();
  const { toast } = useToast();
  const { username, role, clearAuth } = useAuth();
  const { classificationCapabilities, isLoading: capabilitiesLoading } = useCapabilities();
  const { theme, setTheme } = useTheme();
  const {
    layoutMode,
    toggleLayoutMode,
  } = useLayoutPreference();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<string[]>([]);
  const [footerVisible, setFooterVisible] = useState(true);

  // Global browser-fullscreen toggle. Lives in the header so a user who entered
  // fullscreen from the canvas can always exit it after navigating elsewhere.
  const [isAppFullscreen, setIsAppFullscreen] = useState(false);
  useEffect(() => {
    const sync = () => setIsAppFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    sync();
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggleAppFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  };
  // Voluntary change-password (Flow 2). Declared before the parser-profile
  // early return so the hook order stays stable on every route.
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);

  const headerCaptureRef = useRef<HTMLDivElement>(null);
  const footerCaptureRef = useRef<HTMLDivElement>(null);
  const footerTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const isTcsTheme = theme === "tcs-dark";
  const isTcsDark = theme === "tcs-dark";
  const isHorizonUi = theme === "horizon-ui";

  // Store current theme for comparisons to avoid TypeScript type narrowing issues
  const currentTheme = theme;

  // Check if current route is a parser profile page (full-screen mode)
  const isParserProfilePage =
    location === "/document-analyzer" ||
    location === "/parsers/new" ||
    location === "/parsers/new-azure" ||
    location === "/parsers/new-google" ||
    location === "/parsers/new-tesseract" ||
    location === "/parsers/new-paddle" ||
    location === "/parsers/new-unstructured";

  // If parser profile page, render full-screen without layout - MUST BE EARLY!
  if (isParserProfilePage) {
    return <div className="h-screen w-screen overflow-hidden">{children}</div>;
  }

  const handleLogout = async () => {
    // Always clear local state + redirect, regardless of the backend response.
    try {
      await logoutRequest();
    } catch {
      /* ignore — we log out locally either way */
    }
    clearAuth();
    toast({
      title: "Logged out",
      description: "You have been successfully logged out.",
    });
    setLocation("/login");
  };

  // Keyboard shortcut: [ key toggles sidebar collapse (industry standard)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Skip if focus is in an input, textarea, or contenteditable
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || (e.target as HTMLElement)?.isContentEditable) return;
      if (e.key === "[" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        setSidebarCollapsed((prev) => !prev);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  // When enhanced layout loads, collapse all nav groups and redirect to dashboard
  useEffect(() => {
    // Collapse all navigation groups on mount
    setExpandedGroups([]);

    const hasInitialized =
      sessionStorage.getItem("enhanced-layout-initialized") === "true";
    if (!hasInitialized) {
      sessionStorage.setItem("enhanced-layout-initialized", "true");

      // Redirect to dashboard if not already there (but not if on parser profile page)
      if (location !== "/" && !isParserProfilePage) {
        setLocation("/");
      }
    }
  }, []); // Run only once on mount

  // Restructured navigation with logical grouping
  const navigationGroups: NavGroup[] = useMemo(
    () => [
      {
        title: "PROFILES",
        items: [
          { name: "Datasets", href: "/test-dataset", icon: IconFolder },
          { name: "Import", href: "/import-connectors", icon: IconDatabase },
          { name: "Parsers", href: "/parsers", icon: IconDocument },
          { name: "Text Processing", href: "/textprocessing", icon: IconRefresh },
          { name: "Chunking", href: "/chunking", icon: IconChunk },
          { name: "Embedding", href: "/embedding", icon: IconBrain },
          { name: "Entity Extraction", href: "/entity-extraction", icon: IconNetwork },
          { name: "Content Classification", href: "/classification", icon: IconTag },
          { name: "Export", href: "/export", icon: IconDownload },
          { name: "Profile Evaluation", href: "/profileevaluation", icon: IconReport },
        ],
      },
      {
        title: "PIPELINES",
        items: [
          { name: "Studio", href: "/workflow-designer", icon: IconPipeline },
          { name: "Monitor", href: "/process-jobs", icon: IconActivity },
        ],
      },
      {
        title: "SEARCH",
        items: [
          {
            name: "Administration",
            href: "/api",
            icon: IconSettings,
            hidden: true,
          },
          { name: "Administration", href: "/api/manage-new", icon: IconSettings },
          {
            name: "Redesign Form (Prototype)",
            href: "/redesign-api",
            icon: IconAgent,
            hidden: true,
          },
          { name: "Logs", href: "/api-logs", icon: IconDocument },
          {
            name: "Evaluation",
            href: "/evaluation-metrics",
            icon: IconChart,
            hidden: true,
          },
          {
            name: "Evaluation",
            href: "/evaluation-metrics-new",
            icon: IconChart,
          },
        ],
      },
      {
        title: "CHAT",
        items: [
          {
            name: "Knowledge Assistant",
            href: "/chat-with-ck",
            icon: IconChat,
          },
          {
            name: "Chat Admin",
            href: "/chat-with-ck/admin",
            icon: IconSecurity,
            roles: ["admin"],
          },
        ],
      },
      {
        title: "GUARDRAILS",
        items: [
          {
            name: "Policies",
            href: "/guardrails/policies",
            icon: IconList,
          },
          {
            name: "Create Policy",
            href: "/guardrails/policies/new",
            icon: IconAdd,
          },
          {
            name: "Test Policy",
            href: "/guardrails/test",
            icon: IconTest,
          },
          {
            name: "Guardrail Feed",
            href: "/guardrails/events",
            icon: IconReport,
          },
        ],
      },
      {
        title: "SYSTEM",
        items: [
          {
            name: "Token Usage",
            href: "/costing",
            icon: IconCosting,
          },
          {
            name: "Health Check",
            href: "/system-settings/health-report",
            icon: IconActivity,
          },
          {
            name: "Connections",
            href: "/system-settings/connectors",
            icon: IconLink2,
          },
          { name: "Users", href: "/admin/users", icon: IconUsers },
          { name: "Sitemap", href: "/sitemap.html", icon: IconSitemap },
          { name: "Help Guide", href: "/help", icon: IconHelp },
        ],
      },
    ],
    [],
  );

  const { data: chatMode } = useChatMode();

  // Capability-gated items (Content Classification, CLF-06). Hidden only once
  // capabilities have loaded and say so — never while loading.
  const hiddenByCapability = useMemo(() => {
    const hidden = new Set<string>();
    if (capabilitiesLoading) return hidden;
    if (!classificationCapabilities.some((c) => c.is_enabled)) hidden.add("/classification");
    // Basic Knowledge Assistant (CHAT_ACCESS_MODE=basic) has no demo users to manage.
    if (chatMode === "basic") hidden.add("/chat-with-ck/admin");
    return hidden;
  }, [capabilitiesLoading, classificationCapabilities, chatMode]);

  // Role-aware navigation — only show groups the current role may access.
  // This is UX only; the backend enforces real permissions regardless.
  const visibleNavigationGroups = useMemo(
    () =>
      navigationGroups
        .filter((group) => canAccessNavGroup(role, group.title))
        .map((group) => ({
          ...group,
          items: group.items.filter(
            (item) => hasRole(role, item.roles) && !hiddenByCapability.has(item.href),
          ),
        })),
    [navigationGroups, role, hiddenByCapability],
  );

  const toggleGroup = (groupTitle: string) => {
    setExpandedGroups((prev) =>
      prev.includes(groupTitle)
        ? prev.filter((g) => g !== groupTitle)
        : [...prev, groupTitle],
    );
  };

  // Find the best (longest prefix) matching nav item in a group
  const findBestMatch = (items: NavItem[]) => {
    let best: NavItem | null = null;
    for (const item of items) {
      const matches =
        location === item.href || location.startsWith(item.href + "/");
      if (matches && (!best || item.href.length > best.href.length)) {
        best = item;
      }
    }
    return best;
  };

  // Auto-expand only the group containing the active page
  useEffect(() => {
    // Skip auto-expand for root path
    if (location === "/") {
      return;
    }

    for (const group of navigationGroups) {
      const bestMatch = findBestMatch(group.items);
      if (bestMatch) {
        // Only expand this group, collapse all others
        setExpandedGroups((prev) => {
          // Only update if not already set to avoid unnecessary re-renders
          if (prev.length === 1 && prev[0] === group.title) {
            return prev;
          }
          return [group.title];
        });
        return;
      }
    }
  }, [location, navigationGroups]);

  // Generate breadcrumbs based on current location
  const breadcrumbs = useMemo(() => {
    const crumbs: Array<{
      label: string;
      href: string;
      groupTitle: string | null;
    }> = [{ label: BRAND.name, href: "/", groupTitle: null }];

    // Special case: root path (Dashboard)
    if (location === "/") {
      crumbs.push({ label: "Dashboard", href: "/", groupTitle: null });
      return crumbs;
    }

    for (const group of navigationGroups) {
      // Find best (longest prefix) matching item to avoid /api matching when /api/manage-new is the real target
      const bestMatch = findBestMatch(group.items);
      if (bestMatch) {
        const item = bestMatch;
        const isExactMatch = location === item.href;
        const isSubRoute = location.startsWith(item.href + "/");

        if (isExactMatch || isSubRoute) {
          // Add group title breadcrumb.
          // Use the first item's href in the group for navigation
          const firstVisibleItem = group.items.find((i) => !i.hidden);
          const firstItemHref =
            firstVisibleItem?.href || group.items[0]?.href || "#";
          crumbs.push({
            label: group.title,
            href: firstItemHref,
            groupTitle: group.title as string,
          });

          // Add page breadcrumb (always clickable if we're on a sub-route)
          crumbs.push({ label: item.name, href: item.href, groupTitle: null });

          // Add sub-route breadcrumbs if we're not on the exact page
          if (isSubRoute && !isExactMatch) {
            const subPath = location.replace(item.href + "/", "");
            // Handle both single segments and nested paths
            const segments = subPath.split("/");
            let formatted = segments
              .map((segment) =>
                segment
                  .split("-")
                  .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
                  .join(" "),
              )
              .join(" / ");

            // If sub-route is "Create" but URL has ?name= param, show "Edit" instead
            try {
              const params = new URLSearchParams(window.location.search);
              if (formatted === "Create" && params.has("name")) {
                formatted = "Edit";
              }
            } catch (_) {}

            crumbs.push({ label: formatted, href: location, groupTitle: null });
          }

          return crumbs;
        }
      }
    }

    // Fallback: if no match found, just return home
    return crumbs;
  }, [location, navigationGroups]);

  const handleBreadcrumbClick = (crumb: {
    label: string;
    href: string;
    groupTitle: string | null;
  }) => {
    // Navigate to the href if it's valid and not the current page
    if (crumb.href && crumb.href !== "#" && crumb.href !== location) {
      setLocation(crumb.href);

      // If it's a group title, also expand that group in the sidebar
      if (crumb.groupTitle && !expandedGroups.includes(crumb.groupTitle)) {
        setExpandedGroups([...expandedGroups, crumb.groupTitle]);
      }
    }
  };

  

  // Auto-hide footer for TCS theme after 2 seconds of inactivity
  useEffect(() => {
    if (!isTcsTheme) return;

    // Show footer initially, then hide after 2 seconds
    setFooterVisible(true);
    footerTimeoutRef.current = setTimeout(() => {
      setFooterVisible(false);
    }, 2000);

    return () => {
      if (footerTimeoutRef.current) {
        clearTimeout(footerTimeoutRef.current);
      }
    };
  }, [isTcsTheme, location]); // Reset on location change

  useEffect(() => {
    if (!isTcsTheme) return;

    const handler = (event: Event) => {
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest<HTMLAnchorElement>("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (
        !href ||
        href.startsWith("http") ||
        href.startsWith("https") ||
        href.startsWith("mailto:")
      ) {
        return;
      }
      if (!href.startsWith("/")) {
        return;
      }
      event.preventDefault();
      setLocation(href);
    };

    const elements = [
      headerCaptureRef.current,
      footerCaptureRef.current,
    ].filter(Boolean) as HTMLElement[];
    elements.forEach((element) => element.addEventListener("click", handler));

    return () => {
      elements.forEach((element) =>
        element.removeEventListener("click", handler),
      );
    };
  }, [isTcsTheme, setLocation]);

  const sidebar = (
    <aside
      className={cn(
        "bg-sidebar border-r border-sidebar-border flex flex-col transition-all duration-200 ease-in-out overflow-hidden",
        sidebarCollapsed ? "w-20" : "w-64",
      )}
      style={{
        willChange: "width",
        ...(isTcsTheme
          ? {
              backgroundColor: "var(--tcs-color-background, #0a0e14)",
              backgroundImage:
                "linear-gradient(180deg, rgba(36,105,188,0.04) 0%, rgba(10,14,20,0) 35%)",
              borderColor: "var(--tcs-color-divider, #1e293b)",
              color: "var(--tcs-color-text-primary, #f0f4f8)",
              fontFamily:
                "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
            }
          : isHorizonUi
            ? {
                backgroundColor: "#FFFFFF",
                borderColor: "#E0E5F2",
                color: "#2B3674",
                fontFamily: "'DM Sans', 'Inter', sans-serif",
              }
            : {}),
      }}
    >
      {/* TCS Logo Section - Only for non-TCS themes */}
      {!isTcsTheme && !sidebarCollapsed && (
        <div className="px-4 py-5 border-b border-sidebar-border">
          <div className="flex items-center">
            <img
              src={
                theme === "light" || theme === "horizon-ui"
                  ? "/assets/logos/tcs-logo-dark.svg"
                  : "/assets/logos/tcs-logo-white.svg"
              }
              alt="Tata Consultancy Services"
              className="h-14 w-auto object-contain"
              style={{
                filter:
                  theme === "material" ? "brightness(0) invert(1)" : "none",
              }}
            />
          </div>
        </div>
      )}
      {!isTcsTheme && sidebarCollapsed && (
        <div className="p-3 border-b border-sidebar-border flex justify-center">
          <img
            src="/assets/logos/tata-logo-white.svg"
            alt="TATA"
            className="h-12 w-12 object-contain"
            style={{
              filter:
                theme === "light" || theme === "horizon-ui"
                  ? "brightness(0)"
                  : theme === "material"
                    ? "brightness(0) invert(1)"
                    : "none",
            }}
          />
        </div>
      )}
      {/* Navigation */}
      <TooltipProvider>
        <nav
          className="flex-1 p-3 space-y-2 overflow-y-auto"
          role="navigation"
          aria-label="Main navigation"
        >
          {canAccessNavGroup(role, "DASHBOARD") && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Link
                  href="/"
                  className={cn(
                    "flex items-center w-full rounded-lg px-4 py-3 text-sm font-medium transition-all duration-200",
                    sidebarCollapsed ? "justify-center" : "gap-3",
                    !isHorizonUi && "hover:translate-x-1",
                    location === "/"
                      ? isHorizonUi
                        ? "text-[#2B3674] bg-transparent font-bold rounded-none border-r-4 border-r-[#4318FF]"
                        : "bg-sidebar-primary text-white shadow-md"
                      : isHorizonUi
                        ? "text-[#707EAE] hover:text-[#2B3674] hover:bg-[rgba(67,24,255,0.06)]"
                        : cn(
                            "hover:bg-white/10 hover:text-white",
                            isTcsTheme
                              ? "text-white"
                              : "text-sidebar-foreground",
                          ),
                  )}
                  data-active={location === "/"}
                  aria-current={location === "/" ? "page" : undefined}
                >
                  {location === "/" && isHorizonUi ? (
                    <IconBadge
                      icon={IconDashboard}
                      size="sm"
                      variant="primary"
                      className={cn("shrink-0", !sidebarCollapsed && "mr-3")}
                      strokeWidth={1.75}
                    />
                  ) : (
                    <IconDashboard
                      className={cn(
                        "h-5 w-5 shrink-0",
                        sidebarCollapsed && "h-6 w-6",
                      )}
                      strokeWidth={1.75}
                    />
                  )}
                  {!sidebarCollapsed && <span className="truncate">Dashboard</span>}
                </Link>
              </TooltipTrigger>
              <TooltipContent side="right" className="ml-2">
                Dashboard
              </TooltipContent>
            </Tooltip>
          )}

          {visibleNavigationGroups.map((group) => {
            const isExpanded = expandedGroups.includes(group.title);

            if (sidebarCollapsed) {
              // Show flat list with tooltips when collapsed
              return (
                <div key={group.title} className="space-y-1">
                  {group.items
                    .filter((item) => !item.hidden)
                    .map((item) => {
                      const bestMatch = findBestMatch(group.items);
                      const isActive = bestMatch?.href === item.href;
                      const IconComponent = item.icon;

                      return (
                        <Tooltip key={item.name}>
                          <TooltipTrigger asChild>
                            <NavLink
                              href={item.href}
                              className={cn(
                                "flex items-center justify-center w-full px-3 py-3.5 text-sm font-medium rounded-xl transition-all duration-200 hover:scale-105",
                                isActive
                                  ? isHorizonUi
                                    ? "text-[#4318FF] bg-[rgba(67,24,255,0.08)] scale-105"
                                    : "bg-sidebar-primary text-white shadow-lg scale-105"
                                  : isHorizonUi
                                    ? "text-[#2D3868] hover:text-[#1a1f4b] hover:bg-[rgba(67,24,255,0.06)]"
                                    : cn(
                                        "hover:bg-white/10 hover:text-white",
                                        isTcsTheme
                                          ? "text-white"
                                          : "text-sidebar-foreground",
                                      ),
                              )}
                              aria-current={isActive ? "page" : undefined}
                            >
                              {isActive && isHorizonUi ? (
                                <IconBadge
                                  icon={IconComponent}
                                  size="sm"
                                  variant="primary"
                                  strokeWidth={1.75}
                                />
                              ) : (
                                <IconComponent
                                  className="h-6 w-6"
                                  strokeWidth={1.75}
                                />
                              )}
                            </NavLink>
                          </TooltipTrigger>
                          <TooltipContent side="right" className="ml-2">
                            <div>
                              <div className="font-semibold">{item.name}</div>
                              <div className="text-xs text-muted-foreground">
                                {group.title}
                              </div>
                            </div>
                          </TooltipContent>
                        </Tooltip>
                      );
                    })}
                </div>
              );
            }

            // Show grouped navigation when expanded
            return (
              <Collapsible
                key={group.title}
                open={isExpanded}
                onOpenChange={() => toggleGroup(group.title)}
              >
                <CollapsibleTrigger
                  className="w-full"
                  aria-label={`${isExpanded ? "Collapse" : "Expand"} ${group.title} navigation group`}
                >
                  <div
                    className={cn(
                      "flex items-center justify-between px-2 py-2 text-xs font-semibold  tracking-wider transition-colors",
                      isTcsTheme
                        ? "text-white/70 hover:text-white"
                        : isHorizonUi
                          ? "text-[#4A5568] hover:text-[#2B3674] uppercase"
                          : "text-sidebar-foreground/90 hover:text-sidebar-foreground",
                    )}
                  >
                    <span>{group.title}</span>
                    {isExpanded ? (
                      <IconChevronDown className="h-4 w-4" />
                    ) : (
                      <IconChevronRight className="h-4 w-4" />
                    )}
                  </div>
                </CollapsibleTrigger>
                <CollapsibleContent className="space-y-1 mt-1">
                  {group.items
                    .filter((item) => !item.hidden)
                    .map((item) => {
                      const bestMatch = findBestMatch(group.items);
                      const isActive = bestMatch?.href === item.href;
                      const IconComponent = item.icon;

                      return (
                        <NavLink
                          key={item.name}
                          href={item.href}
                          className={cn(
                            "flex items-center w-full px-4 py-3 text-sm font-medium rounded-lg transition-all duration-200",
                            !isHorizonUi && "hover:translate-x-1",
                            isActive
                              ? isHorizonUi
                                ? "text-[#2B3674] bg-transparent font-bold rounded-none border-r-4 border-r-[#4318FF]"
                                : "bg-sidebar-primary text-white shadow-md"
                              : isHorizonUi
                                ? "text-[#707EAE] hover:text-[#2B3674] hover:bg-[rgba(67,24,255,0.06)]"
                                : cn(
                                    "hover:bg-white/10 hover:text-white",
                                    isTcsTheme
                                      ? "text-white"
                                      : "text-sidebar-foreground",
                                  ),
                          )}
                          aria-current={isActive ? "page" : undefined}
                        >
                          {isActive && isHorizonUi ? (
                            <IconBadge
                              icon={IconComponent}
                              size="sm"
                              variant="primary"
                              className="mr-3 shrink-0"
                              strokeWidth={1.75}
                            />
                          ) : (
                            <IconComponent
                              className="mr-3 h-5 w-5 shrink-0"
                              strokeWidth={1.75}
                            />
                          )}
                          <span className="truncate">{item.name}</span>
                        </NavLink>
                      );
                    })}
                </CollapsibleContent>
              </Collapsible>
            );
          })}
        </nav>
      </TooltipProvider>
    </aside>
  );

  const topBar = (
    <div
      className={cn(
        "bg-card border-b border-border px-6 py-3",
        isTcsTheme && "relative overflow-hidden",
      )}
      style={
        isTcsTheme
          ? {
              backgroundColor: "var(--tcs-color-surface, #131a24)",
              backgroundImage:
                "linear-gradient(180deg, rgba(36,105,188,0.06) 0%, rgba(19,26,36,0) 100%)",
              borderColor: "var(--tcs-color-divider, #1e293b)",
              color: "var(--tcs-color-text-primary, #f0f4f8)",
              boxShadow: "inset 0 -1px 0 0 rgba(36,105,188,0.18)",
            }
          : isHorizonUi
            ? {
                backgroundColor: "#FFFFFF",
                borderColor: "#E0E5F2",
                color: "#2B3674",
              }
            : undefined
      }
    >
      <div className="flex items-center justify-between">
        {/* TCS AI Context Builder Branding */}
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-sidebar-primary flex items-center justify-center shadow-sm" style={{ borderRadius: '10px' }}>
            <IconAgent className="h-5 w-5 text-sidebar-primary-foreground" />
          </div>
          <div>
            <h1 className="text-base font-bold text-foreground">
              {BRAND.name}
            </h1>
            <p className="text-xs text-muted-foreground">
              {BRAND.tagline}
            </p>
          </div>
        </div>
        <TooltipProvider>
          <div className="flex items-center space-x-2">

            {/* Help Guide */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label="Help Guide"
                  onClick={() => setLocation("/help")}
                >
                  <IconHelp className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>Help Guide</p>
              </TooltipContent>
            </Tooltip>

            {/* Fullscreen toggle */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={isAppFullscreen ? "Exit full screen" : "Full screen"}
                  onClick={toggleAppFullscreen}
                >
                  {isAppFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>{isAppFullscreen ? "Exit full screen" : "Full screen"}</p>
              </TooltipContent>
            </Tooltip>

            {/* Settings Menu */}
            <DropdownMenu>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" aria-label="Settings">
                      <IconSettings className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Settings & Preferences</p>
                </TooltipContent>
              </Tooltip>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>Display Settings</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {/* <DropdownMenuItem onClick={toggleLayoutMode}>
                  {layoutMode === "enhanced" ? (
                    <>
                      <LayoutGrid className="w-4 h-4 mr-2" /> Switch to Basic
                      Layout
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 mr-2" /> Switch to Enhanced
                      Layout
                    </>
                  )}
                </DropdownMenuItem> */}
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Theme</DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => setTheme("material")}
                  className="flex items-center justify-between"
                >
                  <span className="flex items-center gap-2">
                    <div className="h-4 w-4 rounded-full bg-gradient-to-r from-blue-500 to-purple-600"></div>
                    Material UI
                  </span>
                  {theme === "material" && <IconCheck className="h-4 w-4" />}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setTheme("tcs-dark")}
                  className="flex items-center justify-between"
                >
                  <span className="flex items-center gap-2">
                    <div className="h-4 w-4 rounded bg-gradient-to-r from-blue-600 to-cyan-500"></div>
                    TCS Dark
                  </span>
                  {theme === "tcs-dark" && <IconCheck className="h-4 w-4" />}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setTheme("horizon-ui")}
                  className="flex items-center justify-between"
                >
                  <span className="flex items-center gap-2">
                    <div className="h-4 w-4 rounded-full bg-gradient-to-r from-[#4318FF] to-[#868CFF]"></div>
                    Light Horizon UI
                  </span>
                  {theme === "horizon-ui" && <IconCheck className="h-4 w-4" />}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* User profile badge (username, role, logout) */}
            <div className="ml-2 pl-2 border-l">
              <HeaderUserMenu
                username={username}
                role={role}
                onLogout={handleLogout}
                onChangePassword={() => setChangePasswordOpen(true)}
              />
            </div>
          </div>
        </TooltipProvider>
      </div>
    </div>
  );

  const breadcrumbBar = (
    <div
      className={cn(
        "bg-card border-b border-border px-4 py-2 flex items-center gap-3",
        isHorizonUi && "bg-[#F4F7FE] border-[#E0E5F2]",
      )}
      style={
        isTcsTheme
          ? {
              backgroundColor: "var(--tcs-color-background, #0a0e14)",
              borderColor: "var(--tcs-color-divider, #1e293b)",
              color: "var(--tcs-color-text-secondary, #94a3b8)",
            }
          : undefined
      }
    >
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
        aria-expanded={!sidebarCollapsed}
        aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        className="hover:bg-accent text-muted-foreground hover:text-foreground transition-all duration-200 shrink-0"
      >
        <IconMenu className="h-5 w-5" />
      </Button>
      <Breadcrumb>
        <BreadcrumbList>
          {breadcrumbs.flatMap((crumb, index) => {
            const items = [];
            const isLast = index === breadcrumbs.length - 1;
            items.push(
              <BreadcrumbItem key={`crumb-${index}`}>
                <BreadcrumbLink
                  className={cn(
                    "cursor-pointer hover:text-foreground transition-colors",
                    isLast && "font-semibold text-foreground",
                  )}
                  onClick={(e) => {
                    e.preventDefault();
                    handleBreadcrumbClick(crumb);
                  }}
                >
                  {crumb.label}
                </BreadcrumbLink>
              </BreadcrumbItem>,
            );
            if (index < breadcrumbs.length - 1) {
              items.push(<BreadcrumbSeparator key={`sep-${index}`} />);
            }
            return items;
          })}
        </BreadcrumbList>
      </Breadcrumb>
    </div>
  );

  const mainContent = (
    <main
      id="main-content"
      className={cn("flex-1 flex flex-col overflow-hidden")}
      style={
        isTcsDark
          ? {
              backgroundColor: "var(--tcs-color-background, #0a0e14)",
              color: "var(--tcs-color-text-primary, #f0f4f8)",
              fontFamily:
                "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
            }
          : undefined
      }
      role="main"
    >
      {!isTcsTheme && topBar}
      {breadcrumbBar}
      {fullBleed ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {children}
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto page-transition">
          <div className="page-shell">{children}</div>
        </div>
      )}
    </main>
  );

  if (isTcsTheme) {
    return (
      <div
        className="h-screen flex flex-col overflow-hidden tcs-dark-scope"
        style={{
          backgroundColor: "var(--tcs-color-background, #0a0e14)",
          backgroundImage: "none",
          color: "var(--tcs-color-text-primary, #f0f4f8)",
          fontFamily:
            "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
        }}
      >
        <div ref={headerCaptureRef}>
          <TcsHeader
            tcsLogo={{
              src: "/assets/logos/tcs-logo-white.svg",
              alt: "Tata Consultancy Services",
              href: "/",
            }}
            tataLogo={{
              src: "/assets/logos/tata-logo-white.svg",
              alt: "TATA",
              href: "/",
            }}
            centerContent={
              <div className="flex items-center justify-between w-full px-4">
                {/* TCS AI Context Builder Branding — matches tcs.com brand prominence */}
                <div className="flex items-center gap-3.5 ml-6">
                  <div
                    className="w-11 h-11 rounded-xl flex items-center justify-center shadow-md shrink-0"
                    style={{
                      background:
                        "linear-gradient(135deg, var(--tcs-brand-blue, #2469bc) 0%, var(--tcs-color-accent, #3b82f6) 100%)",
                      boxShadow:
                        "0 4px 12px rgba(36,105,188,0.35), 0 0 0 1px rgba(255,255,255,0.08) inset",
                    }}
                  >
                    <IconAgent className="h-6 w-6 text-white" strokeWidth={2} />
                  </div>
                  <div className="min-w-0">
                    <h1
                      className="text-xl font-bold leading-tight tracking-tight text-white"
                      style={{ letterSpacing: "-0.01em" }}
                    >
                      {BRAND.name}
                    </h1>
                    <p
                      className="text-sm leading-tight mt-0.5"
                      style={{ color: "var(--tcs-color-text-secondary, #94a3b8)" }}
                    >
                      {BRAND.tagline}
                    </p>
                  </div>
                </div>
                <TooltipProvider>
                  <div className="flex items-center space-x-2">
                    

                    {/* Fullscreen toggle - TCS Theme */}
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="outline"
                          size="sm"
                          className="bg-transparent border-white text-white hover:bg-white hover:text-black"
                          aria-label={isAppFullscreen ? "Exit full screen" : "Full screen"}
                          onClick={toggleAppFullscreen}
                        >
                          {isAppFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>{isAppFullscreen ? "Exit full screen" : "Full screen"}</p>
                      </TooltipContent>
                    </Tooltip>

                    {/* Settings Menu - TCS Theme */}
                    <DropdownMenu>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="outline"
                              size="sm"
                              className="bg-transparent border-white text-white hover:bg-white hover:text-black"
                              aria-label="Settings"
                            >
                              <IconSettings className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                        </TooltipTrigger>
                        <TooltipContent>
                          <p>Settings & Preferences</p>
                        </TooltipContent>
                      </Tooltip>
                      <DropdownMenuContent
                        align="end"
                        className="w-56"
                        sideOffset={16}
                      >
                        <DropdownMenuLabel>Display Settings</DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        {/* <DropdownMenuItem onClick={toggleLayoutMode}>
                          {layoutMode === "enhanced" ? (
                            <>
                              <LayoutGrid className="w-4 h-4 mr-2" /> Switch to
                              Basic Layout
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-4 h-4 mr-2" /> Switch to
                              Enhanced Layout
                            </>
                          )}
                        </DropdownMenuItem> */}
                        <DropdownMenuSeparator />
                        <DropdownMenuLabel>Theme</DropdownMenuLabel>
                        <DropdownMenuItem
                          onClick={() => setTheme("material")}
                          className="flex items-center justify-between"
                        >
                          <span className="flex items-center gap-2">
                            <div className="h-4 w-4 rounded-full bg-gradient-to-r from-blue-500 to-purple-600"></div>
                            Material UI
                          </span>
                          {currentTheme === "material" && (
                            <IconCheck className="h-4 w-4" />
                          )}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => setTheme("tcs-dark")}
                          className="flex items-center justify-between"
                        >
                          <span className="flex items-center gap-2">
                            <div className="h-4 w-4 rounded bg-gradient-to-r from-blue-600 to-cyan-500"></div>
                            TCS Dark
                          </span>
                          {currentTheme === "tcs-dark" && (
                            <IconCheck className="h-4 w-4" />
                          )}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => setTheme("horizon-ui")}
                          className="flex items-center justify-between"
                        >
                          <span className="flex items-center gap-2">
                            <div className="h-4 w-4 rounded-full bg-gradient-to-r from-[#4318FF] to-[#868CFF]"></div>
                            Light Horizon UI
                          </span>
                          {currentTheme === "horizon-ui" && (
                            <IconCheck className="h-4 w-4" />
                          )}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>

                    {/* User profile badge (username, role, logout) - TCS Theme */}
                    <div className="ml-2 pl-2 border-l border-gray-600">
                      <HeaderUserMenu
                        username={username}
                        role={role}
                        onLogout={handleLogout}
                        onChangePassword={() => setChangePasswordOpen(true)}
                        tone="tcs"
                      />
                    </div>
                  </div>
                </TooltipProvider>
              </div>
            }
          />
        </div>
        <div
          className="flex flex-1 min-h-0 overflow-hidden"
          style={{
            backgroundColor: "var(--tcs-color-background, #0a0e14)",
            paddingBottom: 0, // Remove bottom padding to allow content to expand
          }}
        >
          {sidebar}
          {mainContent}
        </div>
        <div
          ref={footerCaptureRef}
          className="fixed bottom-0 left-0 right-0 z-40 transition-transform duration-300 ease-in-out"
          style={{
            transform: footerVisible ? "translateY(0)" : "translateY(100%)",
          }}
          onMouseEnter={() => {
            setFooterVisible(true);
            if (footerTimeoutRef.current) {
              clearTimeout(footerTimeoutRef.current);
            }
          }}
          onMouseLeave={() => {
            footerTimeoutRef.current = setTimeout(() => {
              setFooterVisible(false);
            }, 1000);
          }}
        >
          <TcsFooter
            tcsLogo={{
              src: "/assets/logos/tcs-logo-white.svg",
              alt: "Tata Consultancy Services",
              href: "https://www.tcs.com",
            }}
            tataLogo={{
              src: "/assets/logos/tata-logo-white.svg",
              alt: "TATA",
              href: "https://www.tata.com",
            }}
            companyName="TATA Consultancy Services Limited"
            copyrightText=""
            bottomSlot={
              <div className="tcs-footer__content">
                <div className="tcs-footer__left">
                  <a
                    className="tcs-footer__brand tcs-footer__brand--tcs"
                    href="https://www.tcs.com"
                    aria-label="TCS Home"
                  >
                    <img
                      className="tcs-footer__brand-image"
                      src="/assets/logos/tcs-logo-white.svg"
                      alt="Tata Consultancy Services"
                    />
                  </a>
                </div>
                <div className="tcs-footer__center">
                  <div className="tcs-footer__copyright">
                    <p>&copy;{new Date().getFullYear()} TATA Consultancy Services Limited</p>
                    <div style={{ marginTop: "0.25rem", display: "flex", justifyContent: "center", gap: "0.75rem" }}>
                      <PrivacyFooter variant="app" />
                    </div>
                  </div>
                </div>
                <div className="tcs-footer__right">
                  <a
                    className="tcs-footer__brand tcs-footer__brand--tata"
                    href="https://www.tata.com"
                    aria-label="TATA Home"
                  >
                    <img
                      className="tcs-footer__brand-image tcs-footer__brand-image--tata"
                      src="/assets/logos/tata-logo-white.svg"
                      alt="TATA"
                    />
                  </a>
                </div>
              </div>
            }
          />
        </div>
        {/* Footer hover trigger area - invisible strip at bottom */}
        <div
          className="fixed bottom-0 left-0 right-0 h-2 z-50"
          onMouseEnter={() => {
            setFooterVisible(true);
            if (footerTimeoutRef.current) {
              clearTimeout(footerTimeoutRef.current);
            }
          }}
        />
        <ChangePasswordDialog
          open={changePasswordOpen}
          onOpenChange={setChangePasswordOpen}
        />
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-background transition-all duration-200 ease-in-out">
      {sidebar}
      <div className="flex flex-1 flex-col min-h-0 overflow-hidden">
        {mainContent}
        <footer className="shrink-0 border-t border-border px-4 py-2 flex items-center justify-between bg-background/80">
          <span className="text-xs text-muted-foreground">
            &copy;{new Date().getFullYear()} TATA Consultancy Services Limited
          </span>
          <PrivacyFooter variant="app" />
        </footer>
      </div>
      <ChangePasswordDialog
        open={changePasswordOpen}
        onOpenChange={setChangePasswordOpen}
      />
    </div>
  );
}
