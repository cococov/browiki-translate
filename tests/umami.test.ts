import assert from "node:assert/strict";
import { test } from "node:test";
import { optsOut, readEvent, wikiOrigin, wikiVisit } from "../src/lib/umami.ts";

const site = "6c8ca5f1-ad4e-4c56-b69d-dddc60946148";
const url = "https://wiki.rolatools.com/pt/wiki/episodes";
const visit = (payload: Record<string, unknown>) => wikiVisit({ type: "event", payload }, wikiOrigin, { websiteId: site });

test("Umami receives the public wiki page with personal URL details removed", () => {
  assert.deepEqual(visit({
    website: site,
    hostname: "untrusted.example",
    url: `${url}?q=private#section`,
    referrer: "https://example.com/private?q=secret",
    screen: "1920x1080",
    language: "pt-BR",
  }), {
    website: site,
    hostname: "wiki.rolatools.com",
    url: "/pt/wiki/episodes",
    referrer: "https://example.com",
    screen: "1920x1080",
    language: "pt-BR",
  });
});

test("the proxy only accepts page views that belong to the wiki", () => {
  assert.equal(visit({ website: "other-site", url }), null);
  assert.equal(visit({ website: site, url, name: "custom-event" }), null);
  assert.equal(visit({ website: site, url: "https://rolatools.com/pt" }), null);
  assert.equal(visit({ website: site, url: "https://wiki.rolatools.com/api/pulse" }), null);
  assert.equal(visit({ website: site, url: "https://wiki.rolatools.com/en/index" })?.url, "/en/index");
});

test("open tabs using the previous tracker send new views to the current website", () => {
  const previousWebsiteId = "c0f848e0-849a-4d48-854c-992cc74f63ab";
  const event = { type: "event", payload: { website: previousWebsiteId, url } };
  const result = wikiVisit(event, wikiOrigin, { websiteId: site, previousWebsiteId });
  assert.equal(result?.website, site);
  assert.equal(result?.hostname, "wiki.rolatools.com");
  assert.equal(result?.url, "/pt/wiki/episodes");
});

test("privacy signals and the event size limit apply before forwarding", async () => {
  assert.equal(optsOut(new Request(url, { headers: { DNT: "1" } })), true);
  assert.equal(optsOut(new Request(url, { headers: { "Sec-GPC": "1" } })), true);
  assert.equal(optsOut(new Request(url)), false);
  assert.equal(await readEvent(new Request(url, { method: "POST", body: "x".repeat(4097) })), null);
  assert.deepEqual(await readEvent(new Request(url, { method: "POST", body: '{"type":"event"}' })), { type: "event" });
});
