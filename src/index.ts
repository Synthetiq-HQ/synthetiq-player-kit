import { load } from "./package";
import {
  check,
  handlers,
  https,
  PlayerError,
  type Handler,
  type Approval,
  type Failure,
} from "./policy";
export { PlayerError };
export type { Approval, Failure };
export type Card = { id: string; title: string; image?: string };
export type Part = {
  id: string;
  title: string;
  number?: number;
  subAvailable?: boolean;
  dubAvailable?: boolean;
};
export type Stream = {
  url: string;
  format: "mp4" | "hls";
  subtitles: { url: string; label: string }[];
};

type Row = Record<string, unknown>;
function row(x: unknown): Row {
  check(x && typeof x === "object" && !Array.isArray(x), "BAD_RESULT");
  return x as Row;
}
function text(x: unknown, max = 2048) {
  check(typeof x === "string" && x.trim() && x.length <= max, "BAD_RESULT");
  return x;
}
function rows(x: unknown, key: string, max: number) {
  const list = Array.isArray(x) ? x : row(x)[key];
  check(Array.isArray(list) && list.length <= max, "BAD_RESULT");
  return list.map(row);
}
function media(data: unknown, origins: string[]): Stream {
  const obj =
    typeof data === "string"
      ? { url: data }
      : Array.isArray(data)
        ? { streams: data }
        : row(data);
  const clean = (x: Row) => {
    check(
      !x.drm &&
        !x.encrypted &&
        !x.cookies &&
        !x.licenseUrl &&
        !x.isLive &&
        (!x.headers || Object.keys(row(x.headers)).length === 0),
      "UNSUPPORTED",
    );
  };
  clean(obj);
  const tracks = rows(obj.subtitles ?? [], "items", 24).map((t) => {
    clean(t);
    const url = https(t.url ?? t.file ?? t.src, origins);
    check(/\.vtt$/i.test(url.pathname), "UNSUPPORTED");
    return { url: url.href, label: text(t.label ?? t.lang ?? "Captions", 100) };
  });
  const sources = [obj, ...(Array.isArray(obj.streams) ? obj.streams : [])];
  for (const src of sources) {
    if (typeof src === "string" && !src.includes(":")) continue;
    const s = typeof src === "string" ? { url: src } : row(src);
    clean(s);
    const raw = s.url ?? s.file ?? s.streamUrl;
    if (raw == null) continue;
    const u = https(raw, origins);
    const format = /\.m3u8$/i.test(u.pathname)
      ? "hls"
      : /\.mp4$/i.test(u.pathname)
        ? "mp4"
        : null;
    if (format) return { url: u.href, format, subtitles: tracks };
  }
  throw new PlayerError("UNSUPPORTED");
}

export async function loadModule(
  approval: Approval,
  workerUrl: string,
  signal?: AbortSignal,
) {
  check(
    globalThis.isSecureContext &&
      typeof Worker === "function" &&
      typeof WebAssembly === "object",
    "UNSUPPORTED",
  );
  const worker = new URL(workerUrl, location.href);
  check(
    worker.origin === location.origin &&
      worker.protocol === location.protocol &&
      !worker.username &&
      !worker.password &&
      !worker.search &&
      !worker.hash,
    "UNSUPPORTED",
  );
  const spec = structuredClone(approval);
  const lifetime = new AbortController();
  const life = signal
    ? AbortSignal.any([signal, lifetime.signal])
    : lifetime.signal;
  check(!life.aborted, "CANCELLED");
  const pkg = await load(
    spec,
    AbortSignal.any([life, AbortSignal.timeout(15000)]),
  );
  let active = 0;
  async function call(handler: Handler, ...args: string[]) {
    check(!life.aborted, "CANCELLED");
    check(
      (handlers[spec.contentType] as readonly string[]).includes(handler),
      "UNSUPPORTED",
    );
    args.forEach((x) => text(x));
    check(active < 4, "LIMIT");
    const stop = AbortSignal.any([
      life,
      AbortSignal.timeout(pkg.caps.timeoutMs + 2000),
    ]);
    const job = new Worker(worker, { type: "module", credentials: "omit" });
    active++;
    try {
      return await new Promise<unknown>((resolve, reject) => {
        const fail = (code: Failure) => reject(new PlayerError(code));
        stop.addEventListener(
          "abort",
          () => fail(life.aborted ? "CANCELLED" : "LIMIT"),
          { once: true },
        );
        job.onerror = () => fail("HANDLER");
        job.onmessageerror = () => fail("BAD_RESULT");
        job.onmessage = ({ data }) =>
          data.error ? fail(data.error) : resolve(data.value);
        job.postMessage({ ...pkg, handler, args });
      });
    } finally {
      active--;
      job.terminate();
    }
  }
  function card(r: Row): Card {
    const img = r.image ?? r.poster ?? r.imageUrl ?? r.cover;
    return {
      title: text(r.title ?? r.name, 300),
      id: text(r.href ?? r.id ?? r.url),
      image: img ? https(img, pkg.origins).href : undefined,
    };
  }
  async function parts(id: string, video: boolean): Promise<Part[]> {
    const data = await call(video ? "extractEpisodes" : "extractChapters", id);
    return rows(data, video ? "episodes" : "chapters", 5000).map((r) => ({
      id: text(r.href ?? r.id ?? r.episodeId ?? r.chapterId ?? r.url),
      title: text(
        r.title ??
          r.name ??
          (typeof r.number === "number" ? String(r.number) : undefined),
        300,
      ),
      number: typeof r.number === "number" ? r.number : undefined,
      subAvailable:
        typeof r.subAvailable === "boolean" ? r.subAvailable : undefined,
      dubAvailable:
        typeof r.dubAvailable === "boolean" ? r.dubAvailable : undefined,
    }));
  }
  return Object.freeze({
    id: spec.id,
    name: pkg.name,
    contentType: spec.contentType,
    async search(query: string) {
      return rows(
        await call("searchResults", query),
        "items",
        pkg.caps.homeMaxResults,
      ).map(card);
    },
    async details(id: string) {
      const r = row(await call("extractDetails", id));
      return {
        ...card({ ...r, href: id }),
        description: textOrEmpty(r.description ?? r.synopsis),
      };
    },
    episodes: (id: string) => parts(id, true),
    chapters: (id: string) => parts(id, false),
    async images(id: string) {
      const result = await call("extractImages", id);
      const list = Array.isArray(result) ? result : row(result).images;
      check(Array.isArray(list) && list.length <= 1000, "BAD_RESULT");
      return list.map(
        (x) => https(typeof x === "string" ? x : row(x).url, pkg.origins).href,
      );
    },
    async text(id: string) {
      return text(await call("extractText", id), 1000000);
    },
    async resolve(id: string, audio: "sub" | "dub" = "sub") {
      check(audio === "sub" || audio === "dub", "UNSUPPORTED");
      return media(await call("extractStreamUrl", id, audio), pkg.origins);
    },
    dispose: () => lifetime.abort(),
  });
}
function textOrEmpty(value: unknown) {
  return value ? text(value, 20000) : "";
}
