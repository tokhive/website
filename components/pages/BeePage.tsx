import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { Accordion } from "@/components/Accordion";
import { FaqStructuredData } from "@/components/FaqStructuredData";
import { Footer } from "@/components/Footer";
import { HeadingPrefix } from "@/components/HeadingPrefix";
import { HexField } from "@/components/HexField";
import { Nav } from "@/components/Nav";
import { BeeStructuredData } from "@/components/bee/BeeStructuredData";
import { Link } from "@/i18n/navigation";
import { BEE_RELEASES, type BeeDownloads } from "@/lib/bee-app";
import { BEE_CHOICE, BEE_EXTRAS, BEE_FAQ, BEE_FEATURES, BEE_SHOT, BEE_STEPS, BEE_TRUST } from "@/lib/content/bee";
import { LINKS } from "@/lib/links";

/** A screenshot of the app's window, framed as a desktop window. */
function Shot({ image, alt, priority = false }: { image: string; alt: string; priority?: boolean }) {
  const locale = useLocale();
  return (
    <figure className="bee-shot overflow-hidden rounded-card border border-line-hero bg-surface shadow-popover">
      <div className="flex h-8 items-center gap-1.5 border-b border-line-soft px-3.5" aria-hidden="true">
        <span className="h-2.5 w-2.5 rounded-full bg-paper/15" />
        <span className="h-2.5 w-2.5 rounded-full bg-paper/15" />
        <span className="h-2.5 w-2.5 rounded-full bg-paper/15" />
      </div>
      <Image
        src={`/bee/${image}-${locale}.webp`}
        alt={alt}
        width={BEE_SHOT.width}
        height={BEE_SHOT.height}
        unoptimized
        priority={priority}
        className="block h-auto w-full"
      />
    </figure>
  );
}

function Downloads({ downloads, cta = false }: { downloads: BeeDownloads | null; cta?: boolean }) {
  const t = useTranslations("Bee.download");
  const primary = cta ? "rounded-full bg-ink px-[26px] py-4 font-semibold whitespace-nowrap text-paper" : "btn-primary";
  const secondary = cta
    ? "rounded-full border border-ink/30 px-[22px] py-[15px] font-semibold whitespace-nowrap"
    : "btn-ghost px-[22px] py-3.5 text-[15px] font-semibold";
  if (!downloads) {
    return (
      <a href={BEE_RELEASES} className={primary} target="_blank" rel="noreferrer">
        {t("releases")}
      </a>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <a href={downloads.mac.appleSilicon} className={primary}>
        {t("macAppleSilicon")}
      </a>
      <a href={downloads.mac.intel} className={secondary}>
        {t("macIntel")}
      </a>
      <span
        className={`inline-flex items-center gap-2 rounded-full border border-dashed px-[18px] py-3 text-sm ${cta ? "border-ink/40" : "border-chip-border text-muted"}`}
      >
        {t("windows")}
      </span>
    </div>
  );
}

export function BeePage({ downloads }: { downloads: BeeDownloads | null }) {
  const t = useTranslations("Bee");
  const faq = BEE_FAQ.map((key) => ({ question: t(`faq.items.${key}.question`), answer: t(`faq.items.${key}.answer`) }));
  return (
    <>
      <main className="bee-page">
        <div className="relative overflow-hidden">
          <div className="absolute inset-0 opacity-80">
            <HexField
              cols={40}
              rows={30}
              s={24}
              mode="sparkle"
              interval={260}
              burst={2}
              lit="rgba(200,240,49,.45)"
              line="rgba(242,242,238,.06)"
              fadeMs={1600}
              holdMin={400}
              holdMax={400}
            />
          </div>
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(10,11,12,.95)_0%,rgba(10,11,12,.82)_55%,#0A0B0C_100%)]" />
          <div className="site-container relative">
            <Nav />
            <header className="provider-hero bee-hero flex flex-col gap-14 pt-[72px] pb-24">
              <div className="flex max-w-[860px] flex-col gap-6">
                <span className="eyebrow">{t("hero.eyebrow")}</span>
                <h1 className="provider-title text-[84px] leading-[.92] font-bold tracking-[-.055em]">
                  <HeadingPrefix page="bee" />
                  {t("hero.titleLine1")}
                  <br />
                  <span className="text-volt">{t("hero.titleLine2")}</span>
                </h1>
                <p className="max-w-[620px] text-[19px] leading-[1.5] text-pretty text-text-2">{t("hero.lead")}</p>
                <div className="mt-2 flex flex-col gap-4">
                  <Downloads downloads={downloads} />
                  <p className="font-mono text-[13px] text-muted">
                    {downloads ? t("download.meta", { version: downloads.version }) : t("download.metaNoVersion")}
                  </p>
                  <a
                    href={LINKS.beeInstall}
                    target="_blank"
                    rel="noreferrer"
                    className="self-start border-b border-volt pb-0.5 text-sm font-semibold"
                  >
                    {t("download.cli")}
                  </a>
                </div>
              </div>
              <Shot image="dashboard" alt={t("hero.shot")} priority />
            </header>
          </div>
        </div>
        <div className="site-container">
          <section className="content-section flex flex-col gap-24 border-t border-line pt-24">
            {BEE_FEATURES.map(({ key, image }, i) => (
              <div key={key} className="bee-feature grid items-center gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
                <div className={`section-intro ${i % 2 ? "lg:order-2" : ""}`}>
                  <span className="eyebrow">{t(`features.${key}.eyebrow`)}</span>
                  <h2 className="section-title">{t(`features.${key}.title`)}</h2>
                  <p className="text-base leading-[1.6] text-pretty text-text-2">{t(`features.${key}.description`)}</p>
                  <ul className="mt-2 flex flex-col">
                    {(["one", "two", "three"] as const).map((point) => (
                      <li key={point} className="grid grid-cols-[24px_1fr] gap-2 border-t border-line-soft py-3 text-[15px] leading-[1.5]">
                        <span className="font-mono text-sm text-volt" aria-hidden="true">✓</span>
                        {t(`features.${key}.points.${point}`)}
                      </li>
                    ))}
                  </ul>
                </div>
                <Shot image={image} alt={t(`features.${key}.shot`)} />
              </div>
            ))}
          </section>
          <section className="content-section flex flex-col gap-10 pt-[120px]">
            <div className="section-intro">
              <span className="eyebrow">{t("extras.eyebrow")}</span>
              <h2 className="section-title">{t("extras.title")}</h2>
            </div>
            <div className="grid grid-cols-4 gap-2.5 max-lg:grid-cols-2 max-md:grid-cols-1">
              {BEE_EXTRAS.map((key, i) => (
                <article key={key} className="flex flex-col gap-3 rounded-[18px] bg-surface p-7">
                  <span className="clip-hex flex h-[46px] w-10 items-center justify-center bg-surface-2 font-mono text-[13px] text-volt">
                    0{i + 1}
                  </span>
                  <h3 className="text-lg font-semibold">{t(`extras.items.${key}.title`)}</h3>
                  <p className="text-sm leading-[1.6] text-muted">{t(`extras.items.${key}.description`)}</p>
                </article>
              ))}
            </div>
          </section>
          <section className="content-section flex flex-col gap-10 pt-[120px]">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div className="section-intro">
                <span className="eyebrow">{t("trust.eyebrow")}</span>
                <h2 className="section-title">{t("trust.title")}</h2>
              </div>
              <Link href="/security" className="border-b border-volt pb-0.5 text-sm font-semibold">
                {t("trust.details")}
              </Link>
            </div>
            <div className="grid gap-2.5 md:grid-cols-3">
              {BEE_TRUST.map((key) => (
                <article key={key} className="flex flex-col gap-3 rounded-[18px] bg-surface p-7">
                  <span className="font-mono text-[11px] font-medium tracking-[.1em] text-volt">{t(`trust.items.${key}.label`)}</span>
                  <h3 className="text-lg font-semibold">{t(`trust.items.${key}.title`)}</h3>
                  <p className="text-sm leading-[1.6] text-muted">{t(`trust.items.${key}.description`)}</p>
                </article>
              ))}
            </div>
          </section>
          <section className="content-section split-section grid gap-[72px] pt-[120px] lg:grid-cols-[360px_1fr]">
            <div className="section-intro">
              <span className="eyebrow">{t("choice.eyebrow")}</span>
              <h2 className="section-title">{t("choice.title")}</h2>
              <p className="text-base leading-[1.6] text-text-2">{t("choice.lead")}</p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 max-md:grid-cols-1">
              {BEE_CHOICE.map((key) => (
                <article
                  key={key}
                  className={`flex flex-col gap-3 rounded-[18px] p-7 ${key === "app" ? "border border-volt/40 bg-volt/6" : "bg-surface"}`}
                >
                  <span className="font-mono text-[11px] font-medium tracking-[.1em] text-volt">{t(`choice.items.${key}.label`)}</span>
                  <h3 className="text-xl font-semibold">{t(`choice.items.${key}.title`)}</h3>
                  <p className="text-sm leading-[1.6] text-muted">{t(`choice.items.${key}.description`)}</p>
                  <code className="mt-auto pt-2 font-mono text-xs text-text-2">{t(`choice.items.${key}.meta`)}</code>
                </article>
              ))}
            </div>
          </section>
          <section id="start" className="content-section scroll-mt-8 pt-[120px]">
            <div className="mb-10 flex flex-wrap items-end justify-between gap-6">
              <h2 className="h2">{t("steps.title")}</h2>
              <span className="font-mono text-[13px] text-muted">{t("steps.time")}</span>
            </div>
            <ol className="provider-steps grid grid-cols-3 gap-2.5">
              {BEE_STEPS.map((key, i) => (
                <li
                  key={key}
                  className={`clip-chevron flex min-h-60 flex-col gap-3.5 px-11 pt-8 pb-9 ${i === 2 ? "bg-volt text-ink" : i === 1 ? "bg-surface-2" : "bg-surface"}`}
                >
                  <span className={`font-mono text-[13px] ${i === 1 ? "text-volt" : "opacity-70"}`}>0{i + 1}</span>
                  <h3 className="text-2xl font-semibold tracking-[-.02em]">{t(`steps.items.${key}.title`)}</h3>
                  <p className="text-[15px] leading-[1.55] text-pretty opacity-80">{t(`steps.items.${key}.description`)}</p>
                  <span className="mt-auto pt-2 font-mono text-xs opacity-70">{t(`steps.items.${key}.meta`)}</span>
                </li>
              ))}
            </ol>
          </section>
          <section className="content-section split-section grid gap-20 pt-[120px] lg:grid-cols-[360px_1fr]">
            <div className="section-intro">
              <span className="eyebrow">{t("faq.eyebrow")}</span>
              <h2 className="section-title">{t("faq.title")}</h2>
            </div>
            <Accordion items={faq} />
            <FaqStructuredData items={faq} />
          </section>
          <section className="provider-cta my-[120px] flex flex-wrap items-center justify-between gap-8 rounded-card-lg bg-volt p-14 text-ink">
            <div className="flex flex-col gap-2.5">
              <h2 className="text-5xl leading-none font-bold tracking-[-.04em]">{t("cta.title")}</h2>
              <p>{t("cta.lead")}</p>
            </div>
            <Downloads downloads={downloads} cta />
          </section>
        </div>
        <BeeStructuredData downloads={downloads} />
      </main>
      <Footer compact />
    </>
  );
}
