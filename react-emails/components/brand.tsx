import type { CSSProperties, ReactNode } from "react";
import {
  Body,
  Container,
  Head,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";

/**
 * The rohankhatua.dev board, translated for email: white paper, black ink,
 * Mona Sans with JetBrains Mono for figures, the contribution-graph green as
 * the accent and map blue for links. Mirrors the tokens in app/globals.css.
 *
 * Email clients ignore CSS variables and much of modern CSS, so the tokens are
 * plain hex values and every style is inline.
 */
export const color = {
  paper: "#ffffff",
  ink: "#000000",
  graphite: "#595959",
  rule: "#dadada",
  wash: "#f4f4f4",
  code: "#2da44e",
  link: "#1e6fd9",
} as const;

export const fontSans =
  "'Mona Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
export const fontMono =
  "'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, Consolas, monospace";

/** Small, bold, spaced capitals: the section label used across the site. */
export const eyebrow: CSSProperties = {
  margin: 0,
  fontFamily: fontSans,
  fontSize: "11px",
  fontWeight: 700,
  letterSpacing: "0.09em",
  lineHeight: "16px",
  textTransform: "uppercase",
  color: color.graphite,
};

export const heading: CSSProperties = {
  margin: 0,
  fontFamily: fontSans,
  fontSize: "30px",
  fontWeight: 800,
  fontStretch: "112%",
  letterSpacing: "-0.02em",
  lineHeight: "34px",
  color: color.ink,
};

export const bodyText: CSSProperties = {
  margin: 0,
  fontFamily: fontSans,
  fontSize: "15px",
  lineHeight: "24px",
  color: color.ink,
};

export const mutedText: CSSProperties = {
  ...bodyText,
  fontSize: "14px",
  lineHeight: "22px",
  color: color.graphite,
};

/** The primary action: an ink pill, as on the site's Subscribe button. */
export const pillButton: CSSProperties = {
  display: "inline-block",
  backgroundColor: color.ink,
  color: color.paper,
  borderRadius: "999px",
  padding: "12px 22px",
  fontFamily: fontSans,
  fontSize: "15px",
  fontWeight: 600,
  lineHeight: "18px",
  textDecoration: "none",
};

// The header's contribution-graph mark, with each cell's opacity pre-blended
// onto white (email clients handle neither SVG nor opacity reliably).
const MARK_CELLS = [
  ["#b6dfc1", "#81c895", "#2da44e"],
  ["#81c895", "#2da44e", "#b6dfc1"],
  ["#2da44e", "#b6dfc1", "#57b671"],
];

function BrandMark() {
  return (
    <table
      role="presentation"
      cellPadding={0}
      cellSpacing={0}
      style={{ borderCollapse: "separate", borderSpacing: "2px" }}
    >
      <tbody>
        {MARK_CELLS.map((row, r) => (
          <tr key={r}>
            {row.map((bg, c) => (
              <td
                key={c}
                width={8}
                height={8}
                style={{
                  width: "8px",
                  height: "8px",
                  backgroundColor: bg,
                  borderRadius: "1.5px",
                  fontSize: 0,
                  lineHeight: 0,
                }}
              >
                &nbsp;
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The masthead: mark, wide uppercase wordmark, tagline, 3px ink rule. */
function Masthead({ appUrl }: { appUrl?: string }) {
  const wordmark = (
    <span
      style={{
        fontFamily: fontSans,
        fontSize: "20px",
        fontWeight: 850,
        fontStretch: "125%",
        letterSpacing: "-0.01em",
        lineHeight: "20px",
        textTransform: "uppercase",
        color: color.ink,
      }}
    >
      HN, but better
    </span>
  );

  return (
    <Section style={{ borderBottom: `3px solid ${color.ink}` }}>
      <table role="presentation" cellPadding={0} cellSpacing={0}>
        <tbody>
          <tr>
            <td style={{ padding: "20px 10px 18px 0", verticalAlign: "middle" }}>
              <BrandMark />
            </td>
            <td style={{ padding: "20px 0 18px", verticalAlign: "middle" }}>
              {appUrl ? (
                <Link href={appUrl} style={{ textDecoration: "none" }}>
                  {wordmark}
                </Link>
              ) : (
                wordmark
              )}
              <Text
                style={{
                  ...mutedText,
                  fontSize: "12.5px",
                  lineHeight: "16px",
                  fontWeight: 500,
                  margin: "4px 0 0",
                }}
              >
                A calmer Hacker News reader
              </Text>
            </td>
          </tr>
        </tbody>
      </table>
    </Section>
  );
}

/** A square accent swatch, as before the site's section labels. */
export function Swatch() {
  return (
    <span
      style={{
        display: "inline-block",
        width: "9px",
        height: "9px",
        marginRight: "7px",
        borderRadius: "2px",
        backgroundColor: color.code,
        verticalAlign: "-1px",
      }}
    />
  );
}

const FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Mona+Sans:wdth,wght@75..125,200..900&family=JetBrains+Mono:wght@400;500&display=swap";

/** The shared document: fonts, masthead, a 600px column and the footer. */
export function EmailLayout({
  preview,
  appUrl,
  footer,
  children,
}: {
  preview: string;
  appUrl?: string;
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <Html lang="en">
      <Head>
        <meta name="color-scheme" content="light only" />
        <meta name="supported-color-schemes" content="light" />
        {/* Clients that load web fonts (Apple Mail, iOS) get the site's
            pairing; the rest fall back to the system sans. */}
        <link rel="stylesheet" href={FONTS_URL} />
      </Head>
      <Preview>{preview}</Preview>
      <Body
        style={{
          margin: 0,
          padding: 0,
          backgroundColor: color.paper,
          color: color.ink,
          fontFamily: fontSans,
          WebkitFontSmoothing: "antialiased",
        }}
      >
        <Container
          style={{
            width: "100%",
            maxWidth: "600px",
            margin: "0 auto",
            padding: "0 20px",
            boxSizing: "border-box",
          }}
        >
          <Masthead appUrl={appUrl} />
          {children}
          <Section
            style={{
              borderTop: `1px solid ${color.rule}`,
              marginTop: "32px",
              padding: "20px 0 40px",
            }}
          >
            {footer}
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

export const footerText: CSSProperties = {
  ...mutedText,
  fontSize: "12.5px",
  lineHeight: "19px",
};

export const footerLink: CSSProperties = {
  color: color.graphite,
  textDecoration: "underline",
};
