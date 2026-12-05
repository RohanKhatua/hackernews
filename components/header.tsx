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
      <div className="container max-w-4xl px-4 sm:px-6">
        <div className="flex items-center gap-4 pt-4 pb-3 sm:pt-5">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-3 text-foreground no-underline"
            aria-label="Hacker News, But Better: top stories"
          >
            <BrandMark />
            <span className="min-w-0">
              <span className="block truncate text-[19px] font-[850] uppercase leading-none tracking-[-0.01em] [font-stretch:125%] sm:text-[22px]">
                HN, but better
              </span>
              <span className="mt-1 hidden text-[12.5px] font-medium leading-tight text-muted-foreground sm:block">
                A calmer Hacker News reader
              </span>
            </span>
          </Link>

          <div className="ml-auto flex flex-none items-center gap-4">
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
          className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-3 [scrollbar-width:none] sm:-mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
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
