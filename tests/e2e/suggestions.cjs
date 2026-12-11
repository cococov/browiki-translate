// Run a local wiki with pnpm dev. Install playwright-core outside the project if
// needed and expose it via NODE_PATH. Example:
//   WIKI_TEST_URL=http://127.0.0.1:3000 CHROME_PATH=/path/to/chrome node tests/e2e/suggestions.cjs
// Set WIKI_CAPTURE_DIR to an existing directory to keep the review screenshots.
// All authentication, challenge and suggestion requests are simulated in-browser.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const { join } = require("node:path");

const base = new URL(process.env.WIKI_TEST_URL || "http://127.0.0.1:3000").origin;
const article = "/es/wiki/ragnarok-online";

async function run(browser, mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1380, height: 1000 },
    isMobile: mobile, hasTouch: mobile,
  });
  page.setDefaultTimeout(15000);
  const issues = [];
  page.on("pageerror", err => issues.push(err.message));
  const button = name => page.getByRole("button", { name, exact: true }).first();
  async function capture(name) {
    if (!process.env.WIKI_CAPTURE_DIR) return;
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await page.screenshot({ path: join(process.env.WIKI_CAPTURE_DIR, `wiki3-${name}.png`) });
  }

  let signedIn = false;
  let submitted, decision, sanction;
  let expire = true;
  let conflict = false;
  const item = {
    id: "7deb3c60-cc6b-4ff4-a889-1517d531f9e1", status: "pending", articleId: 58, locale: "es",
    title: "Ragnarök Online", referenceUrl: "https://browiki.org", articlePath: article, authorId: "123456",
    authorName: "Maya", sourceRevision: 49976, sectionLabel: "Servidores",
    changes: [{ id: 1, before: "Un personaje que crees en Freya", after: "Un personaje creado en Freya" }],
    context: [{ id: 1, text: "Un personaje que crees en Freya" }, { id: 2, text: "no podrá entrar en otro servidor." }],
    createdAt: "2026-12-10T14:00:00Z", summary: "Concordancia en la descripción de los servidores.", blockedUntil: null,
  };
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.hostname === "challenges.cloudflare.com") return route.fulfill({
      contentType: "application/javascript",
      body: 'window.turnstile={render:(el,{action,callback})=>{callback(action);return "id"},remove:()=>{}}',
    });
    if (url.origin !== base) return route.abort();
    if (!url.pathname.startsWith("/api/suggestions/")) return route.continue();
    const api = url.pathname.split("/").at(-1);
    const respond = (json, status = 200) => route.fulfill({ json, status });
    const body = route.request().postDataJSON();
    if (api === "session") return respond({
      siteKey: "test", csrf: "test",
      user: signedIn ? { name: "Revisión", id: "54321", role: "admin", blockedUntil: null } : null,
    });
    if (body) assert.equal(route.request().headers()["x-csrf-token"], "test");
    if (api === "login") {
      assert.equal(body.token, "login");
      assert.equal(body.returnTo, article + "#resume-edit");
      signedIn = true;
      return respond({ url: base + article + "?from=discord#resume-edit" });
    }
    if (api === "submit") {
      assert.equal(body.token, "submit");
      if (expire) {
        expire = false;
        return respond({ error: "unauthorized" }, 401);
      }
      if (conflict) return respond({ error: "conflict", edition: { blocks: [{ id: body.changes[0].id, text: "85%" }] } }, 409);
      submitted = body;
      return respond({ id: "done" });
    }
    if (api === "queue") return respond({ items: [item] });
    if (api === "mine") return respond({ items: [{
      ...item, ...submitted, authorId: "54321", status: "rejected", reason: "Motivo del rechazo",
    }] });
    if (api === "history") return respond({ items: [item], events: [
      { reason: "", actorId: "123456", action: "submitted", createdAt: item.createdAt },
    ] });
    if (api === "decision") {
      decision = body;
      return respond({});
    }
    if (api === "sanction") {
      sanction = body;
      return respond({});
    }
    throw Error(api);
  });

  await page.goto(base + article);
  const repeated = page.locator('td [data-block]').filter({ hasText: /^100%$/ });
  assert.equal(await repeated.count(), 2);
  const id = await repeated.nth(1).getAttribute("data-block");
  const block = page.locator(`[data-block="${id}"]`);
  const section = await block.getAttribute("data-section");
  await block.scrollIntoViewIfNeeded();
  await block.evaluate(el => getSelection().setBaseAndExtent(el.firstChild, 0, el.firstChild, 3));
  await button("Sugerir corrección").click();
  assert.equal(await page.evaluate(() => document.activeElement.dataset.block), id);
  assert.equal(await page.evaluate(() => getSelection().toString()), "100");
  await block.fill("95%");
  assert.equal(await repeated.count(), 1);
  const paragraph = page.locator(`[data-section="${section}"]`).filter({ hasText: "Un personaje que crees" }).first();
  const original = await paragraph.textContent();
  await paragraph.fill(original.replace("que crees", "creado"));
  await capture(mobile ? "mobile" : "editor");
  await button("Vista previa").click();
  assert.equal(await block.textContent(), "95%");
  await button("Ver cambios").click();
  assert.equal(await block.locator("del").textContent(), "100");
  assert.equal(await block.locator("ins").textContent(), "95");
  if (!mobile) await capture("diff");
  await button("Cancelar").click();
  assert.equal(await block.textContent(), "100%");
  await page.locator(`[data-edit="${section}"]`).click();
  await block.fill("90%");
  await button("Enviar a revisión (1)").click();
  await page.locator("textarea").fill("Ajuste de texto");
  await button("Iniciar sesión con Discord").click();
  await page.waitForURL("**/*?from=discord*");
  await page.locator(`[data-block="${id}"][contenteditable]`).waitFor();
  assert.equal(await block.textContent(), "90%");
  await button("Enviar a revisión (1)").click();
  assert.equal(await page.locator("textarea").inputValue(), "Ajuste de texto");
  await button("Confirmar envío").click();
  await button("Reintentar").click();
  await button("Confirmar envío").click();
  await page.getByText("Sugerencia enviada").waitFor();
  assert.equal(submitted.changes[0].id, Number(id));
  assert.equal(await block.textContent(), "100%");

  await page.getByText("Mis sugerencias").click();
  await button("Bandeja de revisión").click();
  await page.locator(".suggest-toggle").click();
  await page.locator(".suggest-moderation select").selectOption("rejected");
  await page.locator("[name=reason]").fill("Revisar el significado en portugués.");
  await page.locator("[name=note]").fill("Revisar en conjunto.");
  if (!mobile) {
    await page.setViewportSize({ width: 1380, height: 1150 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await capture("queue");
  }
  await button("Confirmar").click();
  await page.locator(".suggest-moderation").waitFor({ state: "hidden" });
  assert.equal(decision.status, "rejected");
  assert.notEqual(decision.reason, decision.note);
  await page.locator(".suggest-toggle").click();
  await page.locator(".suggest-moderation select").selectOption("banned");
  await page.locator("[name=reason]").fill("Spam");
  page.once("dialog", dialog => dialog.accept());
  await button("Confirmar").click();
  await page.locator(".suggest-moderation").waitFor({ state: "hidden" });
  assert.equal(sanction.until, "infinity");

  await button("Mis sugerencias").click();
  await page.locator(".suggest-toggle").click();
  await page.getByText("Motivo del rechazo", { exact: false }).waitFor();
  await button("Corregir y reenviar").click();
  await page.locator(`[data-block="${id}"][contenteditable]`).waitFor();
  assert.equal(await block.textContent(), "90%");
  conflict = true;
  await button("Enviar a revisión (1)").click();
  await button("Confirmar envío").click();
  await page.getByText("85%", { exact: true }).waitFor();
  await button("Volver a editar").click();
  assert.equal(await block.textContent(), "90%");
  await button("Cancelar").click();
  await page.goto(base + "/en/wiki/ragnarok-online");
  await button("Edit translation").click();
  await button("Cancel").click();
  assert.equal(await page.locator("[contenteditable]").count(), 0);
  assert.deepEqual(issues, []);
  console.log("PASS", mobile ? "mobile" : "desktop");
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
  try {
    await run(browser, false);
    await run(browser, true);
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
