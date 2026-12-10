import { setRequestLocale } from "next-intl/server";
import { BeePage } from "@/components/pages/BeePage";
import { pageMetadata } from "@/i18n/metadata";
import { buildTimeBeeDownloads } from "@/lib/bee-app";

export const generateMetadata = () => pageMetadata("bee", "en");

export default async function Page() {
  setRequestLocale("en");
  return <BeePage downloads={await buildTimeBeeDownloads()} />;
}
