"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { toast } from "sonner";

/**
 * The digest sign-up. On desktop it is a sidebar card; on phones the home page
 * renders it `collapsible`, as a one-line banner above the feed that opens
 * into the full form.
 */
export function NewsletterForm({ collapsible = false }: { collapsible?: boolean }) {
  const [open, setOpen] = useState(!collapsible);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!email) {
      toast("Please enter a valid email address.");
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch("/api/newsletter/subscribe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, name }),
      });

      const data = await response.json();

      if (data.success) {
        toast.success(
          data.message || "Successfully subscribed to the newsletter!",
        );
        setEmail("");
        setName("");
      } else {
        toast.error(data.error || "Failed to subscribe. Please try again.");
      }
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={false}
        className="flex w-full items-center gap-3 rounded-md border-[1.5px] border-foreground px-3.5 py-2.5 text-left"
      >
        <span className="h-2.5 w-2.5 flex-none rounded-[2px] bg-code" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold leading-tight">
            The front page, by email
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            Top stories each morning, free
          </span>
        </span>
        <span className="flex-none rounded-full bg-foreground px-3 py-1.5 text-[13px] font-semibold leading-none text-background">
          Subscribe
        </span>
      </button>
    );
  }

  return (
    <div className="relative rounded-md border-[1.5px] border-foreground p-5">
      {collapsible && (
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="absolute right-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <X className="h-4 w-4" />
          <span className="sr-only">Close sign-up</span>
        </button>
      )}
      <span className="eyebrow mb-2 flex items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-[2px] bg-code" aria-hidden="true" />
        Daily digest
      </span>
      <h2 className="mb-2 text-lg leading-tight">The front page, by email</h2>
      <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
        Top stories each morning, plus picks from your reading history.
      </p>

      <form onSubmit={handleSubmit} className="space-y-2.5">
        <div>
          <Input
            type="email"
            placeholder="your@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoFocus={collapsible}
            className="w-full"
          />
        </div>
        <div>
          <Input
            type="text"
            placeholder="Your name (optional)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full"
          />
        </div>
        <Button type="submit" disabled={isLoading} className="w-full">
          {isLoading ? "Subscribing..." : "Subscribe"}
        </Button>
      </form>
    </div>
  );
}
