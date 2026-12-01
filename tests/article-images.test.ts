import assert from "node:assert/strict";
import test from "node:test";
import { articleImageSource } from "../src/lib/article-images.ts";

test("article images can load directly from bROWiki or use local media", () => {
  const valid = [
    "https://media.browiki.org/f/f9/Valhalla2.png",
    "https://media.browiki.org/thumb/6/6e/Mapa%20do%20%C3%89den.png/400px-Mapa%20do%20%C3%89den.png",
    "/media/eden/map.webp",
  ];
  for (const source of valid) assert.equal(articleImageSource(source), source);
});

test("article images require an allowed host, protocol and image path", () => {
  const invalid = [
    "https://media.browiki.org.example.org/f/f9/Valhalla2.png",
    "https://media.browiki.org@other.example/file.png",
    "https://user:password@media.browiki.org/file.png",
    "https://media.browiki.org:8443/file.png",
    "http://media.browiki.org/file.png",
    "//media.browiki.org/file.png",
    "https://media.browiki.org/page?filename=file.png",
    "/media/../file.png",
    "data:image/png;base64,YQ==",
  ];
  for (const source of invalid) assert.equal(articleImageSource(source), undefined);
});
