import { cp } from "node:fs/promises";

await Promise.all([
  cp(".cache/social-images.json", ".next/standalone/.cache/social-images.json"),
  cp("public", ".next/standalone/public", { recursive: true }),
  cp(".next/static", ".next/standalone/.next/static", { recursive: true }),
  cp("data/article-bodies", ".next/standalone/data/article-bodies", { recursive: true }).catch(error => {
    if (error.code !== "ENOENT") throw error;
  }),
]);
