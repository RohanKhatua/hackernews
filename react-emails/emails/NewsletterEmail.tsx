import { Link, Section, Text } from "@react-email/components";
import {
  EmailLayout,
  Swatch,
  bodyText,
  color,
  dk,
  eyebrow,
  fontMono,
  fontSans,
  footerLink,
  footerText,
  heading,
  mutedText,
} from "../components/brand";

/**
 * A story prepared for the newsletter. `href`/`commentsHref` are prebuilt by
 * email-utils (tracked redirects for subscribers, plain links otherwise) so
 * the template stays link-agnostic.
 */
export interface NewsletterStory {
  id: number;
  title: string;
  url?: string;
  score: number;
  by: string;
  descendants: number;
  recommendationReasons?: string[];
  excerpt?: string;
  href?: string;
  commentsHref?: string;
}

interface NewsletterEmailProps {
  stories: NewsletterStory[];
  date: string;
  appUrl?: string;
  title?: string;
  intro?: string;
  preview?: string;
}

function storyUrl(story: NewsletterStory, appUrl?: string) {
  return story.href
    ? story.href
    : story.url
      ? story.url
      : `${appUrl ?? ""}/item/${story.id}`;
}

function commentsUrl(story: NewsletterStory, appUrl?: string) {
  return story.commentsHref ?? `${appUrl ?? ""}/item/${story.id}`;
}

function domainOf(url?: string) {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

const figure = {
  fontFamily: fontMono,
  fontSize: "12px",
  fontWeight: 500,
  color: color.ink,
} as const;

/** Points, author and comments, laid out like the site's story rows. */
function StoryMeta({
  story,
  appUrl,
}: {
  story: NewsletterStory;
  appUrl?: string;
}) {
  const comments = story.descendants || 0;
  const gap = <span className={dk.rule} style={{ color: color.rule }}>&nbsp;&nbsp;·&nbsp;&nbsp;</span>;
  return (
    <Text className={dk.graphite} style={{ ...mutedText, fontSize: "13px", lineHeight: "20px", margin: "4px 0 0" }}>
      <span className={dk.ink} style={figure}>{story.score}</span>{" "}
      {story.score === 1 ? "point" : "points"}
      {gap}
      {story.by}
      {gap}
      <Link
        href={commentsUrl(story, appUrl)}
        className={dk.graphite}
        style={{ color: color.graphite, textDecoration: "none" }}
      >
        <span className={dk.graphite} style={{ ...figure, color: color.graphite }}>{comments}</span>{" "}
        {comments === 1 ? "comment" : "comments"}
      </Link>
    </Text>
  );
}

function StoryRow({
  story,
  rank,
  appUrl,
  lead,
  last,
}: {
  story: NewsletterStory;
  rank: number;
  appUrl?: string;
  lead: boolean;
  last: boolean;
}) {
  const domain = domainOf(story.url);
  return (
    <Section
      className={dk.ruleBorder}
      style={{
        borderBottom: last ? "none" : `1px solid ${color.rule}`,
        padding: lead ? "20px 0 18px" : "14px 0",
      }}
    >
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
        <tbody>
          <tr>
            <td
              width={28}
              className={dk.graphite}
              style={{
                width: "28px",
                paddingTop: lead ? "6px" : "3px",
                paddingRight: "12px",
                verticalAlign: "top",
                textAlign: "right",
                fontFamily: fontMono,
                fontSize: "12px",
                lineHeight: "16px",
                color: color.graphite,
              }}
            >
              {rank}
            </td>
            <td style={{ verticalAlign: "top" }}>
              {lead && (
                <Text className={dk.code} style={{ ...eyebrow, color: color.code, margin: "0 0 6px" }}>
                  Top story
                </Text>
              )}
              <Text
                className={dk.ink}
                style={{
                  ...bodyText,
                  fontSize: lead ? "21px" : "17px",
                  lineHeight: lead ? "27px" : "23px",
                  fontWeight: lead ? 750 : 600,
                  letterSpacing: "-0.01em",
                }}
              >
                <Link
                  href={storyUrl(story, appUrl)}
                  className={dk.ink}
                  style={{ color: color.ink, textDecoration: "none" }}
                >
                  {story.title}
                </Link>
                {domain && (
                  <span
                    className={dk.graphite}
                    style={{
                      fontFamily: fontSans,
                      fontSize: "12px",
                      fontWeight: 400,
                      letterSpacing: 0,
                      color: color.graphite,
                    }}
                  >
                    {" "}
                    ({domain})
                  </span>
                )}
              </Text>
              {story.excerpt && (
                <Text
                  className={dk.graphite}
                  style={{
                    ...mutedText,
                    fontSize: lead ? "15px" : "14px",
                    lineHeight: lead ? "23px" : "21px",
                    margin: "4px 0 0",
                  }}
                >
                  {story.excerpt}
                </Text>
              )}
              <StoryMeta story={story} appUrl={appUrl} />
              {story.recommendationReasons &&
                story.recommendationReasons.length > 0 && (
                  <Text
                    className={dk.graphite}
                    style={{
                      ...mutedText,
                      fontSize: "12.5px",
                      lineHeight: "18px",
                      margin: "6px 0 0",
                    }}
                  >
                    <Swatch />
                    Recommended because{" "}
                    {story.recommendationReasons.join(" and ")}.
                  </Text>
                )}
            </td>
          </tr>
        </tbody>
      </table>
    </Section>
  );
}

export const NewsletterEmail = ({
  stories,
  date,
  appUrl,
  title = "Daily Top 5",
  intro = "Here are today's top stories from Hacker News:",
  preview,
}: NewsletterEmailProps) => {
  return (
    <EmailLayout
      preview={preview ?? `Hacker News ${title} • ${date}`}
      appUrl={appUrl}
      footer={
        <>
          <Text className={dk.graphite} style={footerText}>
            You&apos;re receiving this email because you subscribed to the
            Hacker News newsletter.
          </Text>
          <Text className={dk.graphite} style={{ ...footerText, margin: "6px 0 0" }}>
            <Link href="{{unsubscribe_link}}" className={dk.graphite} style={footerLink}>
              Unsubscribe
            </Link>{" "}
            from these emails
            {appUrl && (
              <>
                {" · "}
                <Link href={appUrl} className={dk.graphite} style={footerLink}>
                  Read on the web
                </Link>
              </>
            )}
            .
          </Text>
        </>
      }
    >
      <Section style={{ padding: "28px 0 8px" }}>
        <Text className={dk.graphite} style={{ ...eyebrow, margin: "0 0 10px" }}>
          <Swatch />
          {date}
        </Text>
        <Text className={dk.ink} style={heading}>{title}</Text>
        <Text className={dk.ink} style={{ ...bodyText, margin: "20px 0 0" }}>{`Hello {{name}},`}</Text>
        <Text className={dk.graphite} style={{ ...mutedText, fontSize: "15px", lineHeight: "24px", margin: "4px 0 0" }}>
          {intro}
        </Text>
      </Section>

      <Section className={dk.inkBorder} style={{ borderTop: `1.5px solid ${color.ink}`, marginTop: "16px" }}>
        {stories.map((story, index) => (
          <StoryRow
            key={story.id}
            story={story}
            rank={index + 1}
            appUrl={appUrl}
            lead={index === 0}
            last={index === stories.length - 1}
          />
        ))}
      </Section>
    </EmailLayout>
  );
};

export default NewsletterEmail;
