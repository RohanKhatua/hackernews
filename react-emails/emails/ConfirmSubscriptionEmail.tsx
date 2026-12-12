import { Button, Link, Section, Text } from "@react-email/components";
import {
  EmailLayout,
  Swatch,
  bodyText,
  color,
  dk,
  eyebrow,
  footerText,
  heading,
  mutedText,
  pillButton,
} from "../components/brand";

interface ConfirmSubscriptionEmailProps {
  name?: string;
  confirmUrl: string;
  /** Magic link binding this browser's reading history to the subscription. */
  claimUrl?: string | null;
}

export const ConfirmSubscriptionEmail = ({
  name,
  confirmUrl,
  claimUrl,
}: ConfirmSubscriptionEmailProps) => {
  return (
    <EmailLayout
      preview="Confirm your Hacker News newsletter subscription"
      footer={
        <Text className={dk.graphite} style={footerText}>
          If you didn&apos;t request this, you can safely ignore this email.
        </Text>
      }
    >
      <Section style={{ padding: "28px 0 0" }}>
        <Text className={dk.graphite} style={{ ...eyebrow, margin: "0 0 10px" }}>
          <Swatch />
          Daily digest
        </Text>
        <Text className={dk.ink} style={heading}>Confirm your subscription</Text>
        <Text className={dk.ink} style={{ ...bodyText, margin: "20px 0 0" }}>{`Hi ${
          name || "there"
        },`}</Text>
        <Text className={dk.graphite} style={{ ...mutedText, fontSize: "15px", lineHeight: "24px", margin: "4px 0 0" }}>
          Please confirm that you want to receive the Hacker News newsletter.
          You&apos;ll get the top stories each morning, plus recommendations
          based on your reading history.
        </Text>
      </Section>

      <Section style={{ padding: "24px 0 8px" }}>
        <Button href={confirmUrl} className={dk.pill} style={pillButton}>
          Confirm subscription
        </Button>
      </Section>

      {claimUrl && (
        <Section
          className={dk.inkBorder}
          style={{
            border: `1.5px solid ${color.ink}`,
            borderRadius: "6px",
            padding: "16px 18px",
            marginTop: "24px",
          }}
        >
          <Text className={dk.graphite} style={{ ...eyebrow, margin: "0 0 6px" }}>Other devices</Text>
          <Text className={dk.graphite} style={{ ...mutedText, margin: "0 0 8px" }}>
            Reading stories on this or another device? Open the link below on
            that device to link its history to your recommendations.
          </Text>
          <Link
            href={claimUrl}
            className={dk.link}
            style={{
              ...bodyText,
              fontSize: "14px",
              fontWeight: 600,
              color: color.link,
              textDecoration: "underline",
            }}
          >
            Sync a device&apos;s reading history
          </Link>
        </Section>
      )}
    </EmailLayout>
  );
};

export default ConfirmSubscriptionEmail;
