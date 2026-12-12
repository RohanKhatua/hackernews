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
 * plain hex values and every style is inline. Dark mode is layered on top: an
 * element that uses a token also takes the matching `dk-*` class (see `dk`),
 * and the stylesheet in EmailLayout repaints those classes for clients that
 * honour `prefers-color-scheme` (Apple Mail, iOS, Outlook for Mac) or apply
 * Outlook.com's dark mode. Clients that drop the stylesheet keep the light
 * design, and clients that force their own inversion (Gmail) still can.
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

/** The `.dark` tokens from app/globals.css. */
export const darkColor = {
  paper: "#000000",
  ink: "#ffffff",
  graphite: "#a6a6a6",
  rule: "#333333",
  wash: "#171717",
  code: "#3fb950",
  link: "#5c9cf0",
} as const;

/**
 * Dark-mode hooks, one per token and property. Put the class on the element
 * whose inline style uses that token, e.g. `color: color.graphite` takes
 * `dk.graphite`; combine several with spaces.
 */
export const dk = {
  bg: "dk-bg", // background: paper, text: ink
  ink: "dk-ink", // color: ink
  graphite: "dk-graphite", // color: graphite
  rule: "dk-rule", // color: rule
  code: "dk-code", // color: code
  link: "dk-link", // color: link
  inkBorder: "dk-ink-border", // border-color: ink
  ruleBorder: "dk-rule-border", // border-color: rule
  codeFill: "dk-code-fill", // background: code
  pill: "dk-pill", // background: ink, color: paper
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
// onto the paper (email clients handle neither SVG nor opacity reliably).
// Cells are named by opacity: 35%, 60%, 80% and 100% of the code green.
const MARK_SHADES = {
  light: { m35: "#b6dfc1", m60: "#81c895", m80: "#57b671", m100: "#2da44e" },
  dark: { m35: "#16411c", m60: "#266f30", m80: "#329440", m100: "#3fb950" },
} as const;
type MarkShade = keyof typeof MARK_SHADES.light;
const MARK_CELLS: MarkShade[][] = [
  ["m35", "m60", "m100"],
  ["m60", "m100", "m35"],
  ["m100", "m35", "m80"],
];

const DARK_RULES = [
  `.dk-bg{background-color:${darkColor.paper}!important;color:${darkColor.ink}!important}`,
  `.dk-ink{color:${darkColor.ink}!important}`,
  `.dk-graphite{color:${darkColor.graphite}!important}`,
  `.dk-rule{color:${darkColor.rule}!important}`,
  `.dk-code{color:${darkColor.code}!important}`,
  `.dk-link{color:${darkColor.link}!important}`,
  `.dk-ink-border{border-color:${darkColor.ink}!important}`,
  `.dk-rule-border{border-color:${darkColor.rule}!important}`,
  `.dk-code-fill{background-color:${darkColor.code}!important}`,
  `.dk-pill{background-color:${darkColor.ink}!important;color:${darkColor.paper}!important}`,
  ...Object.entries(MARK_SHADES.dark).map(
    ([shade, hex]) => `.dk-${shade}{background-color:${hex}!important}`,
  ),
];

// Outlook.com marks the document with data-ogsc / data-ogsb in its dark mode
// instead of matching the media query, so each rule is repeated under those.
const DARK_CSS = `
:root{color-scheme:light dark;supported-color-schemes:light dark}
@media (prefers-color-scheme: dark){${DARK_RULES.join("")}}
${DARK_RULES.map((rule) => `[data-ogsc] ${rule}`).join("\n")}
${DARK_RULES.filter((rule) => rule.includes("background")).map((rule) => `[data-ogsb] ${rule}`).join("\n")}
`;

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
            {row.map((shade, c) => (
              <td
                key={c}
                width={8}
                height={8}
                className={`dk-${shade}`}
                style={{
                  width: "8px",
                  height: "8px",
                  backgroundColor: MARK_SHADES.light[shade],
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
      className={dk.ink}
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
    <Section
      className={dk.inkBorder}
      style={{ borderBottom: `3px solid ${color.ink}` }}
    >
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
                className={dk.graphite}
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
      className={dk.codeFill}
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
        <meta name="color-scheme" content="light dark" />
        <meta name="supported-color-schemes" content="light dark" />
        <style dangerouslySetInnerHTML={{ __html: DARK_CSS }} />
        {/* Clients that load web fonts (Apple Mail, iOS) get the site's
            pairing; the rest fall back to the system sans. */}
        <link rel="stylesheet" href={FONTS_URL} />
      </Head>
      <Preview>{preview}</Preview>
      <Body
        className={dk.bg}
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
            className={dk.ruleBorder}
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
