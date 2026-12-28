import "dotenv/config";
import { downloadFont } from "../src/lib/font-download";
import { downloadPostsAsMdx } from "../src/lib/notion-download";

await downloadFont();

downloadPostsAsMdx("blog");
downloadPostsAsMdx("projects");

console.log("Finished downloading content.");
