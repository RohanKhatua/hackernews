import { ImageResponse } from "next/og";
import { fetchStory, getStoryDomain } from "@/lib/hn";
import { SITE_NAME } from "@/lib/seo";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = `Story discussion on ${SITE_NAME}`;

export default async function Image({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const story = await fetchStory(Number(id));

  const title = story?.title ?? SITE_NAME;
  const domain = getStoryDomain(story?.url);
  const meta = [
    story?.score != null ? `${story.score} points` : null,
    story?.descendants != null ? `${story.descendants} comments` : null,
    domain,
  ]
    .filter(Boolean)
    .join("  ·  ");

  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#ffffff",
          borderBottom: "16px solid #000000",
          color: "#000000",
          padding: "64px",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "14px",
            fontSize: "30px",
            fontWeight: 700,
            color: "#2da44e",
          }}
        >
          <span>Hacker News</span>
          <span style={{ color: "#dadada" }}>·</span>
          <span style={{ color: "#595959" }}>But Better</span>
        </div>

        <div
          style={{
            display: "flex",
            fontSize: title.length > 90 ? "52px" : "64px",
            fontWeight: 700,
            lineHeight: 1.15,
          }}
        >
          {title.slice(0, 160)}
        </div>

        <div style={{ display: "flex", fontSize: "30px", color: "#595959" }}>
          {meta}
        </div>
      </div>
    ),
    size,
  );
}
