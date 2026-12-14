import { unzipSync } from "fflate";
import {
  check,
  https,
  read,
  PlayerError,
  type Approval,
  type Caps,
  handlers,
} from "./policy";

const utf8 = new TextDecoder("utf-8", { fatal: true });
async function pinned(url: URL, pin: string, signal: AbortSignal) {
  check(/^[a-f0-9]{64}$/.test(pin));
  const { response, bytes } = await read(url, signal, 1048576);
  check(response.status === 200, "NETWORK");
  const sha = await crypto.subtle.digest("SHA-256", bytes);
  check(
    Array.from(new Uint8Array(sha), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join("") === pin,
    "PIN_MISMATCH",
  );
  return bytes;
}
function unpack(bytes: Uint8Array) {
  let total = 0;
  const seen = new Set<string>();
  const files = unzipSync(bytes, {
    filter: (f) => {
      check(!seen.has(f.name));
      seen.add(f.name);
      check(seen.size <= 3 && (total += f.originalSize) <= 2000000, "LIMIT");
      check(
        /^(?:[\w-]+\/)?(?:module\.json|manifest\.json|index\.js)$|^[\w-]+\/$/.test(
          f.name,
        ),
      );
      return !f.name.endsWith("/");
    },
  });
  const names = Object.keys(files);
  const name = names.find((k) => k.endsWith(".json"));
  check(name && names.length === 2);
  const js = files[name.slice(0, name.lastIndexOf("/") + 1) + "index.js"];
  check(js && js.length > 0);
  return { manifest: files[name], js };
}
export async function load(spec: Approval, signal: AbortSignal) {
  check(
    Object.hasOwn(handlers, spec.contentType) &&
      typeof spec.id === "string" &&
      /^[A-Za-z0-9._-]{1,128}$/.test(spec.id),
  );
  check(Array.isArray(spec.origins) && spec.origins.length <= 16);
  const origins = spec.origins.map((raw) => {
    const u = https(raw);
    check(raw === u.origin && raw !== location.origin, "UNSUPPORTED");
    return raw;
  });
  const url = https(spec.url);
  const bytes = await pinned(url, spec.sha256, signal);
  try {
    const { manifest, js } =
      spec.entrySha256 !== undefined
        ? {
            manifest: bytes,
            js: await pinned(
              new URL("index.js", url),
              spec.entrySha256,
              signal,
            ),
          }
        : unpack(bytes);
    const m = JSON.parse(utf8.decode(manifest));
    check(
      m.id === spec.id &&
        m.contentType === spec.contentType &&
        typeof m.name === "string" &&
        m.name.trim() &&
        m.name.length <= 160,
    );
    check(
      [2, 3].includes(m.contractVersion) &&
        !m.scriptUrl &&
        !m.config?.scriptUrl &&
        !m.config?.runtime?.scriptUrl,
    );
    check(
      m.config?.runtime?.mode === "local" &&
        m.config.runtime.entry === "index.js",
    );
    if (m.contractVersion === 3) {
      check(
        [m.moduleFamilyId, m.moduleIdentity].every(
          (v) => typeof v === "string" && v.trim(),
        ) &&
          Number.isSafeInteger(m.moduleIdentityNumber) &&
          m.moduleIdentityNumber > 0 &&
          ["stable", "beta", "nightly"].includes(m.releaseTrack),
      );
    }
    const caps: Caps = m.config.caps;
    const bound = (n: number, a: number, b: number) =>
      Number.isSafeInteger(n) && n >= a && n <= b;
    check(
      bound(caps.homeMaxResults, 1, 120) &&
        bound(caps.maxResponseBytes, 16384, 5242880) &&
        bound(caps.timeoutMs, 500, 30000) &&
        bound(caps.maxConcurrentRequests, 1, 8),
    );
    if (m.config.baseUrl) https(m.config.baseUrl, origins);
    const code = utf8.decode(js);
    check(code.trim());
    return { code, caps, origins, name: m.name as string };
  } catch (e) {
    if (e instanceof PlayerError) throw e;
    throw new PlayerError("INVALID_PACKAGE");
  }
}
