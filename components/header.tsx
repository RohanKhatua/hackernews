"use client";

import Link from "next/link";
import { SearchIcon, LogOut } from "lucide-react";
import { usePathname } from "next/navigation";
import { useAuth, useLogout } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "./theme-toggle";

const FEEDS = [
  { href: "/", label: "Top" },
  { href: "/newest", label: "New" },
  { href: "/best", label: "Best" },
  { href: "/ask", label: "Ask" },
  { href: "/show", label: "Show" },
  { href: "/jobs", label: "Jobs" },
  { href: "/topics", label: "Topics" },
  { href: "/recommended", label: "For you" },
];

/**
 * The mark: a corner of a contribution graph, in the code accent that
 * rohankhatua.dev uses for programming projects.
 */
function BrandMark() {
  const cells = [0.35, 0.6, 1, 0.6, 1, 0.35, 1, 0.35, 0.8];
  return (
    <svg
      viewBox="0 0 30 30"
      className="h-[30px] w-[30px] flex-none"
      aria-hidden="true"
    >
      {cells.map((opacity, i) => (
        <rect
          key={i}
          x={(i % 3) * 10 + 1}
          y={Math.floor(i / 3) * 10 + 1}
          width="8"
          height="8"
          rx="1.5"
          fill="hsl(var(--code))"
          fillOpacity={opacity}
        />
      ))}
    </svg>
  );
}

export function Header() {
  const pathname = usePathname();
  const { isAuthenticated, isAdmin } = useAuth();
  const { logout } = useLogout();

  const isActive = (path: string) =>
    path === "/" ? pathname === "/" : pathname.startsWith(path);

  const tabs = isAdmin
    ? [...FEEDS, { href: "/admin/newsletter", label: "Admin" }]
    : FEEDS;

  const utility =
    "inline-flex items-center gap-1.5 text-sm font-medium text-foreground no-underline hover:underline";

  return (
    <header className="border-b-[3px] border-foreground bg-background">
      {/* Phones and tablets: brand and utilities, then the tabs on their own
          row. Desktop: everything on one row. */}
      <div className="container flex max-w-5xl flex-wrap items-center gap-x-6 px-4 sm:px-6">
        <div className="flex w-full min-w-0 items-center justify-between gap-2 lg:contents">
          <Link
            href="/"
            className="order-1 flex min-w-0 items-center gap-2 py-4 sm:gap-3 text-foreground no-underline lg:py-5"
            aria-label="Hacker News, But Better: top stories"
          >
            <BrandMark />
            <span className="min-w-0">
              <span className="block truncate text-[14px] font-[850] min-[400px]:text-[16px] uppercase leading-none tracking-[-0.01em] [font-stretch:125%] sm:text-[22px]">
                HN, but better
              </span>
              <span className="mt-1 hidden text-[12.5px] font-medium leading-tight text-muted-foreground sm:block lg:hidden xl:block">
                A calmer Hacker News reader
              </span>
            </span>
          </Link>

          <div className="order-2 ml-auto flex flex-none items-center gap-2 sm:gap-4 lg:order-3 lg:ml-0">
            <Link
              href="/search"
              className={cn(utility, isActive("/search") && "underline")}
            >
              <SearchIcon className="h-4 w-4" />
              <span className="hidden sm:inline">Search</span>
              <span className="sr-only sm:hidden">Search</span>
            </Link>

            {isAuthenticated ? (
              <button type="button" onClick={() => logout()} className={utility}>
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:inline">Log out</span>
                <span className="sr-only sm:hidden">Log out</span>
              </button>
            ) : (
              <Link
                href="/auth/login"
                className={cn(utility, isActive("/auth/login") && "underline")}
              >
                Log in
              </Link>
            )}

            <ThemeToggle />
          </div>
        </div>

        <nav
          aria-label="Feeds"
          className="order-3 -mx-4 flex w-[calc(100%+2rem)] gap-1.5 overflow-x-auto px-4 pb-3 [scrollbar-width:none] sm:mx-0 sm:w-full sm:px-0 lg:order-2 lg:ml-auto lg:w-auto lg:pb-0 [&::-webkit-scrollbar]:hidden"
        >
          {tabs.map(({ href, label }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex-none whitespace-nowrap rounded-full border-[1.5px] px-3 py-1.5 text-[13.5px] font-[550] leading-none no-underline transition-colors",
                  active
                    ? "border-foreground bg-foreground text-background"
                    : "border-border text-foreground hover:border-foreground",
                )}
              >
                {label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
