import type { Metadata } from "next";
import { Header } from "@/components/header";
import { NewsletterForm } from "@/components/newsletter-form";
import { StoryFeed } from "@/components/story-feed";
import { buildFeedMetadata } from "@/lib/feed-metadata";
import { parsePageParam } from "@/lib/paths";
import { SITE_NAME } from "@/lib/seo";

export const revalidate = 300;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({
	searchParams,
}: {
	searchParams: SearchParams;
}): Promise<Metadata> {
	const { page } = await searchParams;
	const currentPage = parsePageParam(page);
	// The root layout's title template does not apply to this segment, so the
	// site name is added here explicitly.
	const label =
		currentPage > 1 ? `Top stories — Page ${currentPage}` : "Top stories";

	return {
		...buildFeedMetadata("top", currentPage),
		title: { absolute: `${label} | ${SITE_NAME}` },
	};
}

export default async function Home({
	searchParams,
}: {
	searchParams: SearchParams;
}) {
	const { page } = await searchParams;

	return (
		<div className="min-h-screen flex flex-col">
			<Header />
			<main className="flex-1 container max-w-5xl pt-2 pb-6 sm:pb-8 px-4 sm:px-6">
				<div className="grid grid-cols-1 gap-8 md:grid-cols-[minmax(0,1fr)_280px]">
					<div className="min-w-0">
						{/* Phones: the sidebar sits below 30 stories, so the sign-up
						    also gets a compact banner above the feed. */}
						<div className="mb-1 mt-3 md:hidden">
							<NewsletterForm collapsible />
						</div>
						<StoryFeed category="top" page={parsePageParam(page)} heading="Top stories" />
					</div>
					<aside className="hidden md:sticky md:top-6 md:block md:self-start md:pt-3">
						<NewsletterForm />
					</aside>
				</div>
			</main>
		</div>
	);
}
