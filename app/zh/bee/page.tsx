import { setRequestLocale } from "next-intl/server";
import { BeePage } from "@/components/pages/BeePage";
import { pageMetadata } from "@/i18n/metadata";
import { buildTimeBeeDownloads } from "@/lib/bee-app";

export const generateMetadata = () => pageMetadata("bee", "zh");

export default async function Page() {
  setRequestLocale("zh");
  return <BeePage downloads={await buildTimeBeeDownloads()} />;
}
