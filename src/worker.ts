import { execute } from "./guestVm";
import {
  check,
  https,
  read,
  PlayerError,
  type Caps,
  type Handler,
} from "./policy";

self.onmessage = async ({
  data,
}: {
  data: {
    code: string;
    handler: Handler;
    args: string[];
    origins: string[];
    caps: Caps;
  };
}) => {
  let requests = 0,
    active = 0,
    remaining = 12000000;
  const { code, handler, args, origins, caps } = data;
  const life = AbortSignal.timeout(caps.timeoutMs);
  let denied: PlayerError | undefined;
  try {
    const value = await execute(
      code,
      handler,
      args,
      async (raw, fields, verb, body) => {
        active++;
        try {
          check(
            ++requests <= 24 &&
              active <= caps.maxConcurrentRequests &&
              remaining > 0,
            "LIMIT",
          );
          const url = https(raw, origins);
          const method = verb.toUpperCase();
          check(
            ["GET", "HEAD", "POST"].includes(method) &&
              (!body || (method === "POST" && body.length <= 65536)),
            "UNSUPPORTED",
          );
          const headers = new Headers();
          for (const [name, val] of Object.entries(fields)) {
            check(/^(accept|content-type|range)$/i.test(name), "UNSUPPORTED");
            headers.set(name, val);
          }
          const { response, bytes } = await read(
            url,
            life,
            Math.min(remaining, caps.maxResponseBytes),
            { method, headers, body: method === "POST" ? body : null },
          );
          check((remaining -= bytes.length) >= 0, "LIMIT");
          return {
            body: new TextDecoder().decode(bytes),
            url: url.href,
            status: response.status,
            headers: Object.fromEntries(response.headers),
          };
        } catch (e) {
          if (e instanceof PlayerError && e.code !== "NETWORK") denied = e;
          throw e;
        } finally {
          active--;
        }
      },
      life,
    );
    if (denied) throw denied;
    self.postMessage({ value });
  } catch (e) {
    self.postMessage({
      error:
        denied?.code ??
        (e instanceof PlayerError
          ? e.code
          : life.aborted
            ? "LIMIT"
            : "HANDLER"),
    });
  }
};
