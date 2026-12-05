"use client";

import Link from "next/link";
import { ExternalLink, Heart, X } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useState } from "react";
import { Button } from "@/components/ui/button";

interface StoryItemProps {
  /** Numeric HN item id; 0 for articles from other sources. */
  id: number;
  title: string;
  url?: string;
  score: number;
  by: string;
  time: number;
  descendants: number;
  /** Short excerpt of the linked article, when one is available. */
  excerpt?: string;
  /** Internal permalink (e.g. /story/[slug]). Defaults to /item/[id]. */
  href?: string;
  index?: number;
  /** Called after a dismiss is recorded, so lists can drop the row. */
  onDismiss?: (storyId: number) => void;
}

function safeDomain(url?: string): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function StoryItem({
  id,
  title,
  url,
  score,
  by,
  time,
  descendants,
  excerpt,
  href,
  index,
  onDismiss,
}: StoryItemProps) {
  const [liked, setLiked] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [isLiking, setIsLiking] = useState(false);
  const [isDismissing, setIsDismissing] = useState(false);
  const domain = safeDomain(url);
  const formattedTime = formatDistanceToNow(new Date(time * 1000), {
    addSuffix: true,
  });
  const story = { id, title, url, score, by, time, descendants };
  const internalPath = href ?? `/item/${id}`;
  // Non-HN articles have no numeric HN id, so personalization is skipped.
  const canInteract = id > 0;

  // Identity is carried by the httpOnly reader cookie, not the payload.
  const recordInteraction = async (type: "read" | "like" | "dismiss") => {
    if (!canInteract) return;
    try {
      await fetch("/api/interactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        body: JSON.stringify({ storyId: id, type, story }),
      });
    } catch (error) {
      console.error("Error recording interaction:", error);
    }
  };

  const likeStory = async () => {
    if (isLiking || liked) return;

    try {
      setIsLiking(true);
      await recordInteraction("like");
      setLiked(true);
    } finally {
      setIsLiking(false);
    }
  };

  const dismissStory = async () => {
    if (isDismissing || dismissed) return;

    try {
      setIsDismissing(true);
      await recordInteraction("dismiss");
      setDismissed(true);
      onDismiss?.(id);
    } finally {
      setIsDismissing(false);
    }
  };

  if (dismissed) return null;

  const metaLink =
    "text-muted-foreground no-underline hover:text-foreground hover:underline";

  return (
    <article className="border-b border-border py-2.5 last:border-0">
      <div className="flex gap-3">
        {index !== undefined && (
          <span className="w-6 flex-none pt-[3px] text-right font-mono text-xs tabular-nums text-muted-foreground sm:w-7">
            {index}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h3 className="m-0 text-base font-semibold leading-snug tracking-[-0.01em] sm:text-[17px]">
            <Link
              href={url || internalPath}
              className="break-words text-foreground no-underline hover:text-link hover:underline visited:text-muted-foreground"
              target={url ? "_blank" : undefined}
              rel={url ? "noopener noreferrer" : undefined}
              onClick={() => recordInteraction("read")}
            >
              {title}
            </Link>
            {url && domain && " "}
            {url && domain && (
              <Link
                href={url}
                className="inline-flex items-center gap-1 align-baseline text-xs font-normal tracking-normal text-muted-foreground no-underline hover:text-foreground hover:underline"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => recordInteraction("read")}
              >
                <span className="truncate max-w-[160px] sm:max-w-none">
                  {domain}
                </span>
                <ExternalLink className="h-3 w-3 flex-shrink-0" />
              </Link>
            )}
          </h3>
          {excerpt && (
            <p className="m-0 mt-0.5 line-clamp-2 text-sm leading-snug text-muted-foreground break-words">
              {excerpt}
            </p>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-muted-foreground">
            <span className="font-mono text-xs font-medium tabular-nums text-foreground">
              {score}
              <span className="ml-1 font-sans font-normal text-muted-foreground">
                {score === 1 ? "point" : "points"}
              </span>
            </span>
            <Link href={`/user/${by}`} className={metaLink}>
              {by}
            </Link>
            <span>{formattedTime}</span>
            <Link href={internalPath} className={metaLink}>
              <span className="font-mono text-xs tabular-nums">{descendants}</span>{" "}
              {descendants === 1 ? "comment" : "comments"}
            </Link>
            {canInteract && (
              <span className="ml-auto inline-flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isLiking || liked}
                  onClick={likeStory}
                  className={`h-6 w-6 rounded-full p-0 hover:bg-secondary ${liked ? "text-code disabled:opacity-100" : "text-muted-foreground hover:text-foreground"}`}
                >
                  <Heart
                    className="h-3.5 w-3.5"
                    fill={liked ? "currentColor" : "none"}
                  />
                  <span className="sr-only">Like story</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isDismissing}
                  onClick={dismissStory}
                  className="h-6 w-6 rounded-full p-0 text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                  <span className="sr-only">Show fewer stories like this</span>
                </Button>
              </span>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
