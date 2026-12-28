import { access, writeFile } from "node:fs/promises";
import { join } from "node:path";

const FONT_DIR = "src/assets/fonts";
const FONT_FILES = ["ABCAreal-Variable.woff2", "ABCArealMono-Variable.woff2"];
const FONTS_URL = "https://api.github.com/repos/kungpaogao/fonts/contents";

/**
 * ABC Areal's license does not allow its files in this public repo, so they
 * come from a private one. A copy that is already on disk is kept.
 */
export async function downloadFonts(): Promise<void> {
  await Promise.all(FONT_FILES.map(downloadFont));
}

async function downloadFont(file: string): Promise<void> {
  const path = join(FONT_DIR, file);
  const exists = await access(path).then(
    () => true,
    () => false,
  );
  if (exists) return;

  const token = process.env.FONTS_TOKEN;
  if (!token) {
    throw new Error(
      `${path} is missing. Set FONTS_TOKEN to download it, or put the file there yourself.`,
    );
  }

  const response = await fetch(`${FONTS_URL}/${file}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github.raw+json",
    },
  });
  if (!response.ok) {
    throw new Error(
      `Could not download ${file}: GitHub answered ${response.status}. FONTS_TOKEN may have expired, or may not have access to kungpaogao/fonts.`,
    );
  }

  await writeFile(path, Buffer.from(await response.arrayBuffer()));
  console.log(`Downloaded ${file}.`);
}
