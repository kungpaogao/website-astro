import { access, writeFile } from "node:fs/promises";

const FONT_PATH = "src/assets/fonts/ABCAreal-Variable.woff2";
const FONT_URL =
  "https://api.github.com/repos/kungpaogao/fonts/contents/ABCAreal-Variable.woff2";

/**
 * ABC Areal's license does not allow the file in this public repo, so it comes
 * from a private one. A copy that is already on disk is kept.
 */
export async function downloadFont(): Promise<void> {
  const exists = await access(FONT_PATH).then(
    () => true,
    () => false,
  );
  if (exists) return;

  const token = process.env.FONTS_TOKEN;
  if (!token) {
    throw new Error(
      `${FONT_PATH} is missing. Set FONTS_TOKEN to download it, or put the file there yourself.`,
    );
  }

  const response = await fetch(FONT_URL, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github.raw+json",
    },
  });
  if (!response.ok) {
    throw new Error(
      `Could not download ABC Areal: GitHub answered ${response.status}. FONTS_TOKEN may have expired, or may not have access to kungpaogao/fonts.`,
    );
  }

  await writeFile(FONT_PATH, Buffer.from(await response.arrayBuffer()));
  console.log("Downloaded ABC Areal.");
}
