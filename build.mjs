import { build } from "esbuild";
import { cp, mkdir, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
// Overwrite in place: deleting dist under a running `wrangler dev` can leave it serving errors.
if (process.argv.includes("--clean")) await rm("dist", { recursive: true, force: true });
await mkdir("dist/fonts", { recursive: true });
await cp("public", "dist", { recursive: true });
// The commit this was built from, so an error report can be matched to its source map. A + means there were changes on top.
const git = (...a) => execFileSync("git", a, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
let version = "dev";
try { version = git("rev-parse", "--short", "HEAD") + (git("status", "--porcelain") ? "+" : ""); } catch {}
await build({ entryPoints: ["src/client/main.js"], bundle: true, minify: true, sourcemap: true, target: "es2022", format: "esm", define: { __BUILD__: JSON.stringify(version) }, outfile: "dist/game.js" });
const fonts = [["saira-stencil-one", "saira-stencil-one-latin-400-normal"], ["barlow-semi-condensed", "barlow-semi-condensed-latin-500-normal"], ["barlow-semi-condensed", "barlow-semi-condensed-latin-700-normal"]];
for (const [pkg, file] of fonts) await cp(`node_modules/@fontsource/${pkg}/files/${file}.woff2`, `dist/fonts/${file}.woff2`);
