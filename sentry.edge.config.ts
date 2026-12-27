import * as Sentry from "@sentry/nextjs";
import { withoutLinkKey } from "./src/lib/private-link";

const sentryDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn: sentryDsn,
  enabled: process.env.NODE_ENV === "production" && Boolean(sentryDsn),
  tracesSampleRate: 0.1,
  beforeSend: withoutLinkKey,
  beforeSendTransaction: withoutLinkKey,
});
