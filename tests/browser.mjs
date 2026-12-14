import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chromium } from "playwright";
import { zipSync, strToU8 } from "fflate";
import { preview } from "vite";

// Ephemeral single-handler protocol probes. No external provider or distributable modules.
const host = await preview({
  preview: { host: "127.0.0.1", port: 0, open: false },
});
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  const here = host.resolvedUrls.local[0];
  const remote = "https://fixture.invalid";
  const hits = [],
    payloads = new Map();
  await page.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (u.href === here)
      return r.fulfill({ contentType: "text/html", body: "<title>QA</title>" });
    if (u.origin === new URL(here).origin) return r.continue();
    hits.push([u.href, r.request().headers().cookie]);
    const bytes = payloads.get(u.href);
    if (!bytes) return r.abort();
    return r.fulfill({
      body: Buffer.from(bytes),
      headers: { "access-control-allow-origin": "*" },
    });
  });
  await page.goto(here);
  await page.evaluate(async () => {
    window.kit = await import("/index.js");
  });
  const hash = (b) => createHash("sha256").update(b).digest("hex");
  let serial = 0;
  function probe(handler, expr, contentType = "video", zip = true) {
    const id = "qa-" + ++serial;
    const desc = strToU8(
      JSON.stringify({
        id,
        name: id,
        contractVersion: 2,
        contentType,
        config: {
          runtime: { entry: "index.js", mode: "local" },
          caps: {
            timeoutMs: 5000,
            maxResponseBytes: 20000,
            homeMaxResults: 20,
            maxConcurrentRequests: 1,
          },
        },
      }),
    );
    const code = strToU8(
      "globalThis." + handler + "=async (arg)=>(" + expr + ")",
    );
    const bytes = zip
      ? zipSync({ "module.json": desc, "index.js": code })
      : desc;
    const url = remote + "/" + id + "/payload";
    payloads.set(url, bytes);
    if (!zip) payloads.set(remote + "/" + id + "/index.js", code);
    return {
      id,
      contentType,
      url,
      sha256: hash(bytes),
      entrySha256: zip ? undefined : hash(code),
      origins: [remote],
    };
  }
  const run = (spec, method, arg = "abc") =>
    page.evaluate(
      async ({ spec, method, arg }) => {
        try {
          const instance = await window.kit.loadModule(spec, "/worker.js");
          if (method === "dispose") {
            instance.dispose();
            method = "search";
          }
          try {
            return await instance[method](arg);
          } finally {
            instance.dispose();
          }
        } catch (e) {
          return e.code ?? String(e);
        }
      },
      { spec, method, arg },
    );
  payloads.set(remote + "/data", strToU8('[{"href":"a","title":"QA"}]'));
  const search = probe(
    "searchResults",
    '(await fetchv2("https://fixture.invalid/data")).json()',
  );
  assert.equal(
    await run({ ...search, sha256: "0".repeat(64) }, "search"),
    "PIN_MISMATCH",
  );
  assert.equal(hits.length, 1);
  assert.equal((await run(search, "search"))[0].id, "a");
  assert.equal(
    (
      await run(
        probe("extractDetails", "({title:arg})", "video", false),
        "details",
      )
    ).title,
    "abc",
  );
  assert.equal(
    (
      await run(probe("extractEpisodes", "[{href:arg,number:1}]"), "episodes")
    )[0].number,
    1,
  );
  assert.equal(
    (
      await run(
        probe(
          "extractStreamUrl",
          '({streams:["Auto","https://fixture.invalid/qa.m3u8"]})',
        ),
        "resolve",
      )
    ).format,
    "hls",
  );
  assert.equal(
    (
      await run(
        probe("extractStreamUrl", '"https://fixture.invalid/qa.mp4"'),
        "resolve",
      )
    ).format,
    "mp4",
  );
  assert.equal(
    await run(
      probe(
        "extractStreamUrl",
        '({url:"https://fixture.invalid/qa.mp4",headers:{Referer:"x"}})',
      ),
      "resolve",
    ),
    "UNSUPPORTED",
  );
  assert.equal(
    await run(
      probe("extractStreamUrl", '"https://other.invalid/qa.mp4"'),
      "resolve",
    ),
    "UNSUPPORTED",
  );
  assert.equal(await run(probe("extractText", "arg", "text"), "text"), "abc");
  assert.equal(
    (
      await run(
        probe("extractImages", '["https://fixture.invalid/page"]', "image"),
        "images",
      )
    ).length,
    1,
  );
  assert.equal(await run(search, "dispose"), "CANCELLED");
  assert.equal(await run(search, "images"), "UNSUPPORTED");
  assert.equal(
    await run(probe("searchResults", "null"), "search"),
    "BAD_RESULT",
  );
  assert.equal(await run({ ...search, origins: [] }, "search"), "UNSUPPORTED");
  assert.equal(hits.filter(([url]) => url === remote + "/data").length, 1);
  assert(
    hits.every(([url, cookie]) => url.startsWith(remote + "/") && !cookie),
  );
  assert.equal(
    await page.evaluate(() => localStorage.length + sessionStorage.length),
    0,
  );
  console.log(
    "PASS: ES build + worker/WASM, ZIP + manifest, handlers, CORS fixtures, trust, cancellation and storage",
  );
} finally {
  await browser.close();
  await host.close();
}
