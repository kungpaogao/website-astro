import "dotenv/config";
import { downloadFonts } from "../src/lib/font-download";
import { downloadPostsAsMdx } from "../src/lib/notion-download";

await downloadFonts();

downloadPostsAsMdx("blog");
downloadPostsAsMdx("projects");

console.log("Finished downloading content.");
