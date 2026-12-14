import {
  newQuickJSWASMModuleFromVariant,
  type QuickJSHandle,
} from "quickjs-emscripten-core";
import variant from "@jitl/quickjs-wasmfile-release-sync";

type Transport = (
  url: string,
  headers: Record<string, string>,
  method: string,
  body: string | null,
  opts: Record<string, unknown>,
) => Promise<{
  status: number;
  body: string;
  headers: Record<string, string>;
  url: string;
}>;

// All callbacks and unresolved Promises live in QuickJS. Only JSON crosses the bridge.
const bootstrap = String.raw`
(() => {
  const bridge = globalThis.__bridge;
  delete globalThis.__bridge;
  const {stringify, parse} = JSON;
  const send = (...args) => bridge(stringify(args));
  const pending = new Map();
  let serial = 0;
  globalThis.console = {log(){}, warn(){}, error(){}, debug(){}, info(){}};
  globalThis.atob = s => send("atob", String(s));
  globalThis.btoa = s => send("btoa", String(s));
  globalThis.URL = class URL {
    constructor(input, base) {
      const data = JSON.parse(send("url", String(input), base === undefined ? null : String(base)));
      if (!data) throw new TypeError("Invalid URL");
      const pairs = data.pairs;
      delete data.pairs;
      Object.assign(this, data);
      this.searchParams = {
        get: k => pairs.find(p => p[0] === k)?.[1] ?? null,
        getAll: k => pairs.filter(p => p[0] === k).map(p => p[1]),
        has: k => pairs.some(p => p[0] === k),
        entries: () => pairs.values(),
        [Symbol.iterator]: () => pairs.values(),
        toString: () => this.search.slice(1)
      };
    }
    toString() { return this.href }
    toJSON() { return this.href }
  };
  globalThis.setTimeout = (fn, ms, ...args) => {
    if (typeof fn !== "function") throw new TypeError("Callback required");
    const id = ++serial;
    send("timer", id, Number(ms) || 0);
    pending.set(id, () => fn(...args));
    return id;
  };
  globalThis.clearTimeout = id => {
    send("clear", id);
    pending.delete(id);
  };
  globalThis.fetchv2 = async (url, headers, method, body, opts) => {
    const id = ++serial;
    const r = await new Promise((resolve,reject) => {
      send("request", id, String(url), headers || {}, String(method || "GET"),
           body == null ? null : String(body), opts || {});
      pending.set(id, (value, failed) => failed ? reject(new Error("Request failed")) : resolve(value));
    });
    const pairs = Object.entries(r.headers);
    Object.defineProperty(r.headers, "get", {value: name =>
      pairs.find(p => p[0].toLowerCase() === String(name).toLowerCase())?.[1] ?? null});
    r.ok = r.status >= 200 && r.status < 300;
    r.text = async () => r.body;
    r.json = async () => JSON.parse(r.body);
    return r;
  };
  globalThis.fetch = (url, init = {}) => fetchv2(url,
    Array.isArray(init.headers) ? Object.fromEntries(init.headers) : init.headers,
    init.method, init.body, init.redirect === "manual" ? {followRedirects:false} : {});
  return async wire => {
    const [id, value, extra] = parse(wire);
    if (id === 0) {
      if (!Object.hasOwn(globalThis, value) || typeof globalThis[value] !== "function")
        throw new Error("Missing module handler");
      return stringify((await globalThis[value](...extra)) ?? null);
    }
    const callback = pending.get(id);
    pending.delete(id);
    if (callback) callback(value, extra);
  };
})()
`;

export async function execute(
  code: string,
  handler: string,
  args: unknown[],
  request: Transport,
  signal: AbortSignal,
  executionMs = 1500,
): Promise<unknown> {
  signal.throwIfAborted();
  const input = JSON.stringify([0, handler, args]);
  if (code.length > 2_000_000 || input.length > 2_000_000)
    throw Error("Module input limit");
  const engine = await newQuickJSWASMModuleFromVariant(variant);
  signal.throwIfAborted();
  const vm = engine.newContext();
  const rt = vm.runtime;
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  const queue: string[] = [];
  let wake: (() => void) | undefined;
  let closed = false,
    requests = 0,
    active = 0,
    calls = 0,
    jobs = 0;
  let failure = "";
  const deadline = performance.now() + 45_000;
  let cpuDeadline = performance.now() + Math.min(4000, executionMs);
  const stop = () => {
    if (performance.now() >= Math.min(cpuDeadline, deadline))
      failure ||= "Module time limit";
    return !!failure || signal.aborted;
  };
  function check() {
    signal.throwIfAborted();
    if (stop()) throw Error(failure);
  }
  const notify = () => wake?.();
  const alarm = setTimeout(() => {
    failure ||= "Module time limit";
    notify();
  }, 45_000);
  signal.addEventListener("abort", notify);
  let budget = 12_000_000;
  function enqueue(id: number, value: unknown, failed = false) {
    if (closed) return;
    const message = JSON.stringify([id, value, failed]);
    if ((budget -= message.length) < 0) failure = "Module response limit";
    else queue.push(message);
    notify();
  }
  function dispatch(raw: string): string {
    if (++calls > 2048 || raw.length > 1_000_000 || stop()) {
      failure ||= "Module bridge limit";
      return "";
    }
    const payload = JSON.parse(raw);
    if (!Array.isArray(payload)) throw Error("Invalid bridge payload");
    const [op, id, a, b, c, d, e] = payload;
    if (["request", "timer", "clear"].includes(op) && !Number.isSafeInteger(id))
      throw Error("Invalid bridge ID");
    switch (op) {
      case "atob":
        return atob(id);
      case "btoa":
        return btoa(id);
      case "url": {
        try {
          const u = new URL(id, a ?? undefined);
          return JSON.stringify({
            href: u.href,
            origin: u.origin,
            protocol: u.protocol,
            host: u.host,
            hostname: u.hostname,
            port: u.port,
            pathname: u.pathname,
            search: u.search,
            hash: u.hash,
            username: u.username,
            password: u.password,
            pairs: [...u.searchParams],
          });
        } catch {
          return "null";
        }
      }
      case "timer":
        if (timers.size >= 64 || timers.has(id)) failure = "Module timer limit";
        else
          timers.set(
            id,
            setTimeout(
              () => {
                timers.delete(id);
                enqueue(id, null);
              },
              Math.min(45_000, Math.max(0, a)),
            ),
          );
        break;
      case "clear":
        clearTimeout(timers.get(id));
        timers.delete(id);
        break;
      case "request":
        if (++requests > 64 || active >= 12) {
          failure = "Module request limit";
          break;
        }
        if (
          typeof a !== "string" ||
          !b ||
          typeof b !== "object" ||
          Array.isArray(b) ||
          Object.values(b).some((v) => typeof v !== "string") ||
          typeof c !== "string" ||
          (d !== null && typeof d !== "string") ||
          !e ||
          typeof e !== "object" ||
          Array.isArray(e)
        ) {
          enqueue(id, null, true);
          break;
        }
        active++;
        void (async () => {
          try {
            const response = await request(a, b, c, d, e);
            enqueue(id, response);
          } catch {
            enqueue(id, null, true);
          } finally {
            active--;
          }
        })();
        break;
    }
    return "";
  }
  const owned: QuickJSHandle[] = [];
  function take(result: ReturnType<typeof vm.evalCode>) {
    if (result.error) {
      result.error.dispose();
      check();
      throw Error("Module execution failed");
    }
    return result.value;
  }
  try {
    rt.setMemoryLimit(32 * 1024 * 1024);
    rt.setMaxStackSize(512 * 1024);
    rt.setInterruptHandler(stop);
    vm.newFunction("bridge", (value) =>
      vm.newString(dispatch(vm.getString(value))),
    ).consume((fn) => vm.setProp(vm.global, "__bridge", fn));
    const run = take(vm.evalCode(bootstrap));
    owned.push(run);
    take(vm.evalCode(code, "main.js", { type: "global" })).dispose();
    const invoke = (wire: string) => {
      const arg = vm.newString(wire);
      try {
        return take(vm.callFunction(run, vm.undefined, arg));
      } finally {
        arg.dispose();
      }
    };
    check();
    const promise = invoke(input);
    owned.push(promise);
    for (;;) {
      check();
      const batch = rt.executePendingJobs(64);
      if (batch.error) {
        batch.error.dispose();
        check();
        throw Error("Module job failed");
      }
      if ((jobs += batch.value) > 8192) throw Error("Module job limit");
      check();
      const state = vm.getPromiseState(promise);
      if (state.type === "rejected") {
        state.error.dispose();
        throw Error("Module handler failed");
      }
      if (state.type === "fulfilled") {
        try {
          const json = vm.getString(state.value);
          if (json.length > 4_000_000) throw Error("Module output limit");
          return JSON.parse(json);
        } finally {
          state.value.dispose();
        }
      }
      if (queue.length) {
        invoke(queue.shift()!).dispose();
        continue;
      }
      if (rt.hasPendingJob()) continue;
      if (!active && !timers.size) throw Error("Module promise stalled");
      // Transport latency counts against wall time, not guest CPU.
      const started = performance.now();
      await new Promise<void>((resolve) => {
        wake = resolve;
      });
      wake = undefined;
      cpuDeadline += performance.now() - started;
    }
  } finally {
    closed = true;
    signal.removeEventListener("abort", notify);
    clearTimeout(alarm);
    for (const timer of timers.values()) clearTimeout(timer);
    for (const handle of owned) handle.dispose();
    vm.dispose();
  }
}
