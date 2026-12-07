import { copyFileSync, mkdirSync } from "node:fs";
// Local build only: no npm, fetch, model files or native binary retrieval.
mkdirSync(".local/build", { recursive: true });
for (const file of ["manifest.json", "popup.html"]) {
  copyFileSync(file, ".local/build/" + file);
}
