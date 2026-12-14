export type Failure =
  | "INVALID_PACKAGE"
  | "PIN_MISMATCH"
  | "UNSUPPORTED"
  | "BAD_RESULT"
  | "NETWORK"
  | "LIMIT"
  | "HANDLER"
  | "CANCELLED";
export class PlayerError extends Error {
  constructor(public readonly code: Failure) {
    super(code);
    this.name = "PlayerError";
  }
}
export function check(
  ok: unknown,
  code: Failure = "INVALID_PACKAGE",
): asserts ok {
  if (!ok) throw new PlayerError(code);
}
export function https(value: unknown, origins?: readonly string[]) {
  check(
    typeof value === "string" && value.length <= 4096 && URL.canParse(value),
    "UNSUPPORTED",
  );
  const u = new URL(value);
  check(
    u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(u.hostname) &&
      !/\.(local|internal|localhost|lan)$/.test(u.hostname) &&
      (!origins || origins.includes(u.origin)),
    "UNSUPPORTED",
  );
  return u;
}
export async function read(
  url: URL,
  signal: AbortSignal,
  max: number,
  init: RequestInit = {},
) {
  try {
    const response = await fetch(url, {
      ...init,
      mode: "cors",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      cache: "no-store",
      signal,
    });
    const reader = response.body?.getReader();
    const parts: Uint8Array<ArrayBuffer>[] = [];
    let length = 0;
    while (reader) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > max) {
        await reader.cancel();
        throw new PlayerError("LIMIT");
      }
      parts.push(part.value);
    }
    const bytes = new Uint8Array(length);
    let at = 0;
    for (const part of parts) {
      bytes.set(part, at);
      at += part.length;
    }
    return { response, bytes };
  } catch (e) {
    if (e instanceof PlayerError) throw e;
    throw new PlayerError(signal.aborted ? "CANCELLED" : "NETWORK");
  }
}
export type Caps = {
  homeMaxResults: number;
  maxResponseBytes: number;
  timeoutMs: number;
  maxConcurrentRequests: number;
};
export type Kind = "video" | "image" | "text";
export type Approval = {
  id: string;
  url: string;
  sha256: string;
  contentType: Kind;
  origins: readonly string[];
  entrySha256?: string;
};
export const handlers = {
  video: [
    "searchResults",
    "extractDetails",
    "extractEpisodes",
    "extractStreamUrl",
  ],
  image: [
    "searchResults",
    "extractDetails",
    "extractChapters",
    "extractImages",
  ],
  text: ["searchResults", "extractDetails", "extractChapters", "extractText"],
} as const;
export type Handler = (typeof handlers)[Kind][number];
