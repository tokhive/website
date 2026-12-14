/**
 * Where to download the Bee desktop app. The app's own updater reads a manifest
 * kept at a fixed address; it names the latest version and, for each Mac
 * architecture, the update archive, which sits in the same release as the dmg
 * a person installs from. Windows builds are not published yet.
 */
export const BEE_RELEASES = "https://github.com/tokhive/bee/releases";
const MANIFEST = `${BEE_RELEASES}/download/desktop-latest/latest.json`;

export type BeeDownloads = {
  version: string;
  mac: { appleSilicon: string; intel: string };
};

type Manifest = { version?: unknown; platforms?: Record<string, { url?: unknown } | undefined> };

/** The dmg beside an update archive, `Bee_<version>_<arch>.app.tar.gz`. */
function dmgFor(manifest: Manifest, platform: string): string | null {
  const url = manifest.platforms?.[platform]?.url;
  if (typeof url !== "string" || !url.startsWith(`${BEE_RELEASES}/download/`) || !url.endsWith(".app.tar.gz")) return null;
  return url.replace(/\.app\.tar\.gz$/, ".dmg");
}

/** The latest release's downloads, or null when the manifest lacks either Mac build. */
export function downloadsFrom(manifest: Manifest): BeeDownloads | null {
  const appleSilicon = dmgFor(manifest, "darwin-aarch64");
  const intel = dmgFor(manifest, "darwin-x86_64");
  if (typeof manifest.version !== "string" || !appleSilicon || !intel) return null;
  return { version: manifest.version, mac: { appleSilicon, intel } };
}

async function readDownloads(): Promise<BeeDownloads> {
  const res = await fetch(MANIFEST, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const downloads = downloadsFrom((await res.json()) as Manifest);
  if (!downloads) throw new Error("the manifest names no Mac build");
  return downloads;
}

let snapshot: Promise<BeeDownloads | null> | undefined;

/**
 * Read while the static site is built, so the download buttons link straight
 * to the dmgs. A release after the build keeps the older links working (each
 * release keeps its files, and the app updates itself on first start). A read
 * is tried twice, since each build worker reads on its own; when both fail the
 * buttons go to the releases page instead.
 */
export function buildTimeBeeDownloads(): Promise<BeeDownloads | null> {
  snapshot ??= readDownloads()
    .catch(() => readDownloads())
    .catch((error: unknown) => {
      console.warn(`Bee app downloads were not read: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    });
  return snapshot;
}
