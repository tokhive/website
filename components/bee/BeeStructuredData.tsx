import { useLocale, useTranslations } from "next-intl";
import { SITE_URL } from "@/i18n/metadata";
import { LANGUAGE_TAGS, localizedPath, type Locale } from "@/i18n/routing";
import type { BeeDownloads } from "@/lib/bee-app";

// Describes the desktop app for search engines: what it is, where it runs and
// where to download it. The app is free; providers earn by sharing.
export function BeeStructuredData({ downloads }: { downloads: BeeDownloads | null }) {
  const locale = useLocale() as Locale;
  const t = useTranslations("Metadata.bee");
  const data = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Bee",
    applicationCategory: "UtilitiesApplication",
    operatingSystem: "macOS 12+",
    description: t("description"),
    url: `${SITE_URL}${localizedPath("/bee", locale)}`,
    inLanguage: LANGUAGE_TAGS[locale],
    image: `${SITE_URL}/bee/dashboard-${locale}.webp`,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    publisher: { "@id": `${SITE_URL}/#organization` },
    ...(downloads ? { softwareVersion: downloads.version, downloadUrl: downloads.mac.appleSilicon } : {}),
  };
  return (
    <script
      type="application/ld+json"
      // Escape "<" so nothing in the data can close the script element.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
