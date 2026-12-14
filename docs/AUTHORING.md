# Authoring for Synthetiq Player Kit

Target the browser contract below for content you own or have permission to integrate. The Kit loads approved bytes, runs a handler in an isolated JavaScript context, and returns normalized data. It does not supply a player UI or fetch the returned media for you. See [website integration](INTEGRATION.md) for the host API and [agent workflow](AI.md) for acceptance checks.

## Choose the target first

V9 is a native application generation. A module's contract number is a separate field. Successful native import does not imply browser compatibility.

| Area | Native Player V9 | Browser Kit |
| --- | --- | --- |
| Package | Native compatibility rules can include legacy version fields and V4 discovery capabilities. | Numeric `contractVersion` 2 or 3 only. No `formatVersion` fallback. One local script. |
| Content | Native builds can expose discovery feeds, live catalogues, sports metadata and separate data-only formats. Check the specific build. | One of `video` (on demand), `image`, `text`. No combinations, music, live, discovery, guides or data-only imports. |
| Transport | Native networking may have session state and platform-specific request handling. | Credential-free browser requests, approved origins, CORS and fixed header policy. |
| Video | Native stream results can carry quality labels, alternate choices and request headers. | One selected MP4 or HLS URL, optional WebVTT tracks. No quality menu, request-header playback or native session transfer. |

Keep working native packages intact. Where a browser-compatible subset genuinely exists, review and pin its exact bytes separately. Never change a version number, remove a restriction flag or relabel a live stream just to pass validation.

## Host approval and URL policy

The site supplies a trusted public `Approval`, independent of the downloaded package. Do not accept approval values from a visitor, a search result or the package itself. The Kit clones the approval at load time.

| Field | Contract |
| --- | --- |
| `id` | 1-128 ASCII letters, digits, dots, underscores or hyphens. Exact manifest match. |
| `contentType` | Exact lowercase kind from the table above. Must match the manifest. |
| `url` | Absolute HTTPS package URL, or the manifest URL in split mode. |
| `sha256` | SHA-256 of the downloaded ZIP or split manifest bytes, exactly 64 lowercase hex characters. |
| `entrySha256` | Omit for a ZIP. Providing this field selects split mode and pins the sibling script with the same hash syntax. |
| `origins` | Array of at most 16 exact canonical HTTPS origins for runtime requests and returned resources. No path, trailing slash, wildcard, query, fragment or site origin. An empty list grants no resource origins. |

For package and resource URLs, the input must be a parseable absolute string of at most 4,096 UTF-16 code units. The parsed URL must use HTTPS, have no username, password or non-default port, and have a dotted hostname matching `^([a-z0-9-]+\.)+[a-z]{2,}$`. The suffixes `.local`, `.internal`, `.localhost` and `.lan` are excluded. IP literals and single-label hosts do not qualify. Use canonical origin serialization, including lowercase host and no explicit default port.

Package downloads are pinned separately; their origin is neither required in nor added to `origins`. Each runtime URL is checked against that list by exact parsed origin, including artwork, pages, captions and selected media candidates. An ID that happens to look like a URL is still opaque data, not permission to fetch it.

## Package and update procedure

Use UTF-8 for the JSON and JavaScript; invalid encoding fails. Both layouts require a nonblank script. The initial load has a 15-second budget. Each pinned download must return HTTP 200 directly and contain at most 1,048,576 bytes. Hash the exact bytes the browser reads, not a parsed or reserialized representation.

- **ZIP:** exactly two files: either `module.json` or `manifest.json`, alongside `index.js`. Place both at the root or both inside one top-level directory named with ASCII letters, digits, underscores or hyphens. At most three archive entries including an optional directory entry, no duplicate names, at most 2,000,000 declared uncompressed bytes in total. Exclude extra scripts, hidden files, documentation, metadata and nested directories.
- **Split:** the approved URL returns the JSON itself. The loader resolves `index.js` relative to that URL as a sibling, not by appending to the filename or inheriting its query. Both files need independent pins, direct access and appropriate CORS. The loader does not infer the layout from a filename or MIME type.

For an update, preserve the identity fields and stable content IDs, increment `moduleVersion` for versioned distribution, and produce new immutable files. Review script changes, permissions, resource origins and test results before changing the host's approved URL and pins together. Keep the previous complete approval and bytes for rollback. Dispose old instances and load a new approval. The Kit does not compare versions, poll for releases, install updates or treat a release track as access control. Never learn a replacement pin automatically from a failed download.

## Manifest field reference

| Field | Required value |
| --- | --- |
| `id`, `contentType` | Exact approved values. |
| `name` | Nonblank string, at most 160 code units. |
| `contractVersion` | Number 2 or 3. Prefer 3 for a new identity. |
| `config.runtime.mode`, `config.runtime.entry` | Exactly `local` and `index.js`, respectively. |
| `config.baseUrl` | Optional. If set, use an approved absolute HTTPS URL. Validation does not resolve relative handler results or inject a base into the guest. |
| `config.caps.homeMaxResults` | 1-120 search rows. |
| `config.caps.maxResponseBytes` | 16,384-5,242,880 bytes per guest network response. |
| `config.caps.timeoutMs` | 500-30,000 milliseconds per handler invocation. |
| `config.caps.maxConcurrentRequests` | 1-8 simultaneous guest requests per invocation. |
| `moduleFamilyId`, `moduleIdentity` | V3: both nonblank strings. |
| `moduleIdentityNumber` | V3: positive safe integer. |
| `releaseTrack` | V3: `stable`, `beta` or `nightly`. |

All four caps are required safe integers, bounds inclusive. Omit `scriptUrl` at the root, under `config` and under `config.runtime`; truthy values are rejected. Extra metadata does not enable additional runtime features. V3 identity fields do not replace approval pins.

## Guest execution and wire contract

The script is evaluated as global code in a fresh QuickJS context inside a new module worker for **each call**. Provide the exact handler names as own functions on `globalThis`. No ES module imports, DOM, Node APIs, persistent globals, shared session or site storage. A synchronous value or promise is accepted; only JSON crosses the bridge. Missing functions are discovered at invocation, not package load. Await required work before returning. Console methods are silent.

Each input is a nonblank string up to 2,048 code units. Pass IDs through unchanged across calls, including leading zeros and opaque punctuation. String length limits are measured before trimming; whitespace-only required strings fail. In the tables below, aliases are in first non-nullish order, not a search for the first valid value. A malformed earlier value can invalidate the result. Oversized arrays fail rather than being truncated.

| Kind | Host method | Global handler and arguments | Guest result |
| --- | --- | --- | --- |
| All | `search(query)` | `searchResults(query)` | Array of cards or object with `items` array, up to `homeMaxResults`. |
| All | `details(id)` | `extractDetails(id)` | One details object for the selected card. |
| Video | `episodes(id)` | `extractEpisodes(id)` | Array of parts or object with `episodes` array, up to 5,000. |
| Video | `resolve(id, audio)` | `extractStreamUrl(id, audio)` | Stream result for an episode ID. Audio is `sub` (default) or `dub`. |
| Image, text | `chapters(id)` | `extractChapters(id)` | Array of parts or object with `chapters` array, up to 5,000. |
| Image | `images(id)` | `extractImages(id)` | Array or object with `images` array, up to 1,000 ordered absolute URL strings or objects with `url`. Returns URL strings. |
| Text | `text(id)` | `extractText(id)` | One nonblank chapter string, up to 1,000,000 code units. Render as text, never HTML. |

Use card IDs for details and part listings, then the selected part ID for final content. Arrays may be empty. Return objects for card and part rows, not tuples.

- **Card:** `id` comes from `href`, `id`, then `url` (2,048 maximum). `title` comes from `title` or `name` (300 maximum). Optional `image` comes from `image`, `poster`, `imageUrl` or `cover` and is normalized to an approved URL when truthy.
- **Details:** same card normalization, but the requested ID overrides the returned ID. `description` comes from `description` or `synopsis` (20,000 maximum); missing or falsy selection gives the empty string.
- **Part:** `id` comes from `href`, `id`, `episodeId`, `chapterId` or `url` (2,048 maximum). `title` comes from `title`, `name` or a numeric `number` converted to a string (300 maximum). Only numeric `number` and boolean `subAvailable` / `dubAvailable` survive as optional fields. Unknown audio availability is not confirmation.

### Video selection, captions and quality

The guest may return a URL string, an array treated as `streams`, or an object. The Kit considers the outer object first, then an array-valued `streams` in order. A candidate is a URL string or an object with `url`, `file` or `streamUrl`. Plain strings without a colon in the list are skipped as labels. Missing URLs and approved URLs with unrecognized extensions do not select a stream. Invalid URLs or prohibited metadata can stop the call before later candidates.

The first accepted pathname ending in `.mp4` or `.m3u8` (case insensitive) determines `format` as `mp4` or `hls`. A query does not change the pathname. Extensionless endpoints and format hints alone do not qualify. No sorting, quality argument, alternate-stream list, server selection or quality guarantee is exposed. Do not display a guessed resolution. Adaptive quality, if available, belongs to the host playback engine.

Only outer `subtitles` are used: an array or an object with an `items` array, at most 24 objects. Each track needs an approved `.vtt` pathname from `url`, `file` or `src`. Its nonblank label comes from `label`, `lang` or the default `Captions`, at most 100 code units. Tracks are checked before source selection. Output contains only `url`, `format` and `subtitles` (normalized `url` and `label` pairs).

On the outer result, examined candidates and tracks, truthy `drm`, `encrypted`, `cookies`, `licenseUrl` or `isLive` are unsupported. Omit `headers` or use an empty object. Do not discard requirements to make media appear compatible.

**HLS is not recursively validated.** Resolution checks a URL, not the playlist, codecs, keys or requests made by a media element. Before playback, qualify every master and variant playlist, rendition, initialization file, caption and segment, including relative paths after resolution. Require approved HTTPS origins, direct anonymous access, appropriate browser CORS and working range responses where needed. There is no per-segment header, cookie, signing or key hook. Treat encrypted, live, restricted or unverifiable chains as unsupported. If a playback engine cannot enforce the required resource policy, do not enable that path.

## Networking and resource budgets

`fetchv2(url, headers, method, body, opts)` returns a promise. Supply an absolute approved URL, a plain string-to-string header record, a method, optional string body and optional plain options object. The bridge stringifies non-null bodies; it does not JSON-encode an object for you.

- Method defaults to `GET`, normalized to uppercase. Only `GET`, `HEAD` and `POST` are accepted. Only POST may send a nonempty body, at most 65,536 code units.
- Header names are case insensitive: only `Accept`, `Content-Type` and `Range`. Browser restrictions and preflight still apply. No authorization, cookies, custom identity, origin, referrer or user-agent overrides.
- Package and guest reads use CORS, omitted credentials, no referrer, no store and redirect errors. Options cannot change this policy or set a separate timeout. The guest `fetch(url, init)` convenience wrapper forwards headers (record or pairs), method and body; it is not the full browser Fetch API.
- The response has numeric `status`, boolean `ok` for 2xx, `url`, UTF-8 string `body`, browser-visible `headers` with case-insensitive `get(name)`, and async `text()` and `json()`. Check status before parsing. HTTP errors are responses; transport failures reject with a generic guest error. Catching a policy denial does not authorize the operation or clear a recorded denial.
- Other helpers: `atob`, `btoa`, a limited URL snapshot with read-only query operations (`get`, `getAll`, `has`, `entries`, iteration, `toString`), `setTimeout` and `clearTimeout`. Do not depend on a full browser URL implementation or timers surviving the call.

| Scope | Limit |
| --- | --- |
| Loaded instance | Four simultaneous handler calls. Excess calls fail, not queue. |
| Each call | 24 requests, manifest concurrency cap, 12,000,000 total response bytes and per-response cap. Worker deadline is `timeoutMs`; host watchdog adds 2,000 ms, not additional guest time. |
| VM | 32 MiB heap, 512 KiB stack, 1,500 ms execution budget excluding transport waits, 45-second outer VM ceiling. The shorter worker deadline still applies. |
| Bridge | 2,048 dispatches, 1,000,000 code units per dispatch, 12,000,000 queued callback code units cumulatively, 64 outstanding timers, 8,192 promise jobs. Internal request ceilings of 64 total and 12 active never enlarge the worker limits. |
| Serialization | Script and serialized invocation each at most 2,000,000 code units; serialized output at most 4,000,000. Escaping and JSON structure count. |

## Diagnose the first failing stage

1. **Load:** distinguish an HTTP/CORS failure from a bad pin or archive. Check direct 200 responses, both split files, byte counts, UTF-8, directory entries, case and identity. Never skip the digest check.
2. **Guest:** call each handler separately with a real selected ID. Check globals, caps, JSON types, field precedence and pending promises. Debug against approved local tests; console output is intentionally unavailable. Some VM failures surface as `HANDLER`, not `LIMIT`.
3. **Network:** inspect browser requests and any OPTIONS preflight from the actual site origin. The source must allow the request and expose any response headers needed. A native success or non-browser HTTP test does not prove CORS. If the owner cannot provide compatible access, mark unsupported.
4. **Playback:** verify the intended item, audio, caption synchronization, seek and later segments. A resolved URL or HTTP 200 can still return an error document. Check content type, codec support, expiry and each failed child request. Resolve afresh for authorized expiring media; do not persist or log signed URLs.

See [host troubleshooting](INTEGRATION.md#troubleshooting) for worker, asset and error handling.
