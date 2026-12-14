# Website integration

The Kit is a headless browser library. Your site owns navigation, rendering, media controls and error states. Start with one reviewed public `Approval` supplied by the site owner. See [authoring](AUTHORING.md#host-approval-and-url-policy) for its fields and limits. Never derive approval, pins or executable asset paths from visitor input. Everything shipped to a browser is public; include no credentials.

## Install privately and host the runtime

From a trusted local Kit checkout with the locked dependencies installed, `npm run build` produces the distribution. To consume it privately in another project, run `npm pack` in the Kit directory. Its `prepack` hook runs the build. Inspect the file list and install the resulting local archive in the host project with `npm install "$KIT_TARBALL"`, where the variable holds the absolute local archive path. Packing produces a local file, not a publication. No registry release is assumed. The npm archive is not a content ZIP.

Serve one matching build under a versioned static directory on **the page's own origin**:

| Output | Role |
| --- | --- |
| `dist/index.js` | Browser ES module entry, also the package root import. |
| `dist/worker.js` | Module worker entry. Pass its public browser URL to the loader, not a filesystem path. |
| `dist/assets/` | Entire generated tree, including shared JS chunks and WebAssembly. Preserve relative paths and hashed names. |

Copy the complete distribution together, including when a bundler imports the main entry. In Next.js, stage it under a directory in `public/` before the host build; the browser path omits `public`. Include any deployment base path. Installing the archive does not make the worker or its assets publicly reachable. Do not let a framework route, login redirect or HTML fallback handle these files. Serve JavaScript as JavaScript and WASM as `application/wasm`. Switch versions together and keep old chunks reachable for open tabs.

Run in a secure context with module workers, WebAssembly, Web Crypto, `structuredClone`, `URL.canParse`, streaming Fetch, `AbortSignal.any` and `AbortSignal.timeout`. The worker URL resolves against the page URL and must match its origin and protocol, with no credentials, query or fragment. Prefer a root-relative path. Use a directory version, not a cache-busting query. Check that site and worker policies permit same-origin scripts, workers, WASM compilation and necessary connections. Restrict image, media and connection destinations to reviewed resources. Approval is not a substitute for site policy.

## API and lifecycle

Runtime exports: `loadModule` and `PlayerError`. Type exports: `Approval`, `Failure`, `Card`, `Part`, `Stream`. There is no default export.

`await loadModule(approval, workerUrl, signal?)` returns a frozen object with `id`, `name`, `contentType` and these methods:

| Call | Result |
| --- | --- |
| `search(query)` | Promise of `Card[]`: string `id`, `title`, optional `image`. |
| `details(id)` | Promise of a card with string `description`. |
| `episodes(id)` / `chapters(id)` | Promise of `Part[]`: string `id`, `title`, optional numeric `number` and optional booleans `subAvailable`, `dubAvailable`. |
| `resolve(id, audio?)` | Promise of `Stream`: string `url`, `format` of `mp4` or `hls`, and `subtitles` array of string `url` and `label` pairs. Audio is `sub` by default or `dub`. |
| `images(id)` / `text(id)` | Promise of ordered URL strings / one chapter string, respectively. |
| `dispose()` | Synchronous end of this instance's lifetime. |

All methods exist regardless of kind. Branch on `contentType`, not method presence. Use a selected card's exact ID for details and listings. For `video`, call `episodes` then `resolve` with the selected episode ID. For `image` or `text`, call `chapters` then `images` or `text` with the selected chapter ID. Handle empty lists before selection. Render titles, labels, descriptions and chapters as untrusted plain text.

The optional signal covers loading **and the instance lifetime**. Aborting it or calling `dispose()` cancels active work and prevents new calls. There is no per-query signal. Reuse an instance for a session, debounce search, ignore stale results and keep at most four calls in flight. Dispose on teardown or approval change. Stop host media and release its resources separately.

## Vanilla JavaScript

Use a browser ES module. The host supplies `kitEntryUrl` pointing to the deployed `dist/index.js`, `workerUrl` pointing to its sibling, and `approval` from reviewed public configuration. This one-shot search receives a nonblank query and a lifetime signal from its caller. For a continuing detail view, move disposal to the view's teardown.

```js
export async function searchOnce({ kitEntryUrl, workerUrl, approval }, query, signal) {
  const { loadModule } = await import(kitEntryUrl);
  const client = await loadModule(approval, workerUrl, signal);
  try {
    return await client.search(query);
  } finally {
    client.dispose();
  }
}
```

## React and Next.js

With the local archive installed, import the package inside a client effect. A client component may still be prerendered: do not start a worker at module scope or during render. Pass stable, serializable public `approval` and `workerUrl` props. This component owns one instance per approval and worker path, handles strict-mode cleanup, and starts searches only on form submission.

```jsx
'use client';

import { useEffect, useRef, useState } from 'react';

export function KitSearch({ approval, workerUrl }) {
  const current = useRef(null);
  const [state, setState] = useState('Loading');
  const [cards, setCards] = useState([]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let client;
    setCards([]);
    setState('Loading');

    async function start() {
      const { loadModule } = await import('synthetiq-player-kit');
      if (signal.aborted) return;
      client = await loadModule(approval, workerUrl, signal);
      if (signal.aborted) {
        client.dispose();
        return;
      }
      current.current = client;
      setState('Ready');
    }

    start().catch(() => {
      if (!signal.aborted) setState('Unavailable');
    });
    return () => {
      current.current = null;
      controller.abort();
      client?.dispose();
    };
  }, [approval, workerUrl]);

  async function submit(event) {
    event.preventDefault();
    const client = current.current;
    const query = new FormData(event.currentTarget).get('query')?.trim();
    if (!client || !query || state === 'Searching') return;
    setState('Searching');
    setCards([]);
    try {
      const results = await client.search(query);
      if (current.current !== client) return;
      setCards(results);
      setState(results.length ? 'Ready' : 'No results');
    } catch {
      if (current.current === client) setState('Search failed');
    }
  }

  return (
    <form onSubmit={submit}>
      <label>Search <input name="query" required maxLength={2048} /></label>
      <button disabled={['Loading', 'Unavailable', 'Searching'].includes(state)}>
        Search
      </button>
      <p role="status">{state}</p>
      <ul>{cards.map(card => <li key={card.id}>{card.title}</li>)}</ul>
    </form>
  );
}
```

## Media handoff

A successful resolution is data, not proof of playback. Check browser format and codec support. Use an approved anonymous playback path, attach validated WebVTT tracks and provide an unsupported state when the target browser cannot play the media. The Kit does not download, proxy or recursively validate playback resources. Direct browser media loads are separate from guest fetches; qualify their credential, referrer, CORS and origin behavior independently. Review [HLS and quality limits](AUTHORING.md#video-selection-captions-and-quality) before enabling playback. Do not forward session material or introduce a relay.

## Troubleshooting

First distinguish a failed entry import, a rejected load, a failed handler and a host rendering or playback problem. A successful load does not start the worker until a method is called. Inspect the first failing request in browser developer tools without retaining sensitive URLs or content.

| Symptom or `PlayerError.code` | Check |
| --- | --- |
| Blank page, import error, worker startup error | Secure context, base path, same-origin worker, actual response MIME and body, missing chunks, stale versions, WASM and content security policy. Browser import and worker-construction exceptions may be native errors. |
| `INVALID_PACKAGE` | Identity, hash syntax, contract, layout, caps, UTF-8 and JSON. |
| `PIN_MISMATCH` | Compare received bytes to the approved artifact. Stop; restore the reviewed version or independently approve a new one. |
| `UNSUPPORTED` | Runtime features, origin policy, method for the selected kind, audio, media requirements or headers. |
| `NETWORK` | Direct response status, redirects, DNS/TLS, CORS and preflight. Guest transport rejection may instead surface as `HANDLER`. |
| `BAD_RESULT` | Blank or overlong input, row types, alias precedence, arrays and field limits. |
| `LIMIT` | Concurrent calls, worker deadline, request count or byte budgets. Reduce work before retrying. |
| `HANDLER` | Worker load, missing global, guest exception, rejected promise, VM limits or serialization. |
| `CANCELLED` | Lifetime abort, disposal or an aborted read, including a download timeout. Ignore stale results after teardown. |
| Resolution succeeds but playback stalls | Inspect actual media type, codec, ranges, expiry, child playlists, segments and captions. A URL suffix is not a decoder test. |

Use `error instanceof PlayerError` before handling a Kit error by `code`. Provide a generic fallback for browser exceptions. Surface a concise status; do not expose raw response bodies or sensitive request data.
