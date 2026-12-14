# Agent workflow for Player Kit

Use these prompts in order. Give the agent only the approved public configuration, authorized interface documentation, target browsers and a clearly bounded working directory. A missing permission, pin or capability is a blocker, not a value to invent.

## 1. Assess fit before building

> Read [AUTHORING.md](AUTHORING.md) and [INTEGRATION.md](INTEGRATION.md). If the Kit checkout is available, compare them with the installed version's policy, package loader, guest VM, worker and public entry. Make no edits yet. Identify the one requested content kind, stable item and part IDs, allowed operations, required resource origins and target browsers. For each step from search to final content, mark supported, unsupported or unverified and give the evidence. Separate native V9 behavior from Kit behavior. Ask for missing approvals. Do not request private keys, account sessions or browser cookies.

**Decision:** proceed only with an authorized, browser-compatible path. Check package delivery, data reads and final resources separately. Native success, a public page or a successful command-line request does not establish browser permission. Stop if the path requires privileged headers, authentication, live or encrypted playback, unapproved destinations or incompatible cross-origin access. Do not propose a workaround.

## 2. Build or review a package

> Work only on the approved target and supplied contract. Preserve existing identity and stable content IDs. Choose one supported contract version and one content kind. List its required global handlers, inputs, return fields, caps and failure conditions before implementing. Keep each invocation independent. Use only the documented guest APIs and authorized data. Validate status and types before parsing; preserve empty results and unknown availability. Never fabricate metadata, languages, quality or final content. Keep the existing native distribution unchanged.

> Review the finished package offline. Check file names, directory depth, duplicate entries, byte limits, strict UTF-8, local entry, identity, runtime caps and handler coverage. Check exact ID propagation from search through final selection. Compute SHA-256 over each final artifact, distinguish ZIP and split mode, and present the proposed public approval changes for independent review. Do not replace trusted pins automatically, modify a live catalogue or publish anything.

**Review output:** return artifact paths, byte counts, digests, origin changes, compatibility differences and blockers. Separate static validation from actual execution. Use only authorized local test inputs; keep test material outside distribution files.

## 3. Integrate into a site

> Read the existing site's routing, asset pipeline and UI lifecycle. Use the supplied public approval and reviewed worker path only. For private consumption, use the local Kit archive or matching built files. Keep dist/index.js, dist/worker.js and all of dist/assets together on the site origin. Load only in the browser. Follow the exact loadModule signature and returned methods. Wire search, details, part selection and the appropriate final operation into the existing UI. Handle empty, pending, cancelled, unsupported and failed states. Render guest strings as text. Clean up on navigation and approval changes. Do not add a backend, media relay, tracking, analytics, portal or account integration.

> Before enabling media, establish that the browser can consume every required resource directly under the approved policy. Report what the Kit validated versus what the site playback engine must enforce. Do not infer selectable quality from stream labels or promise HLS support from a resolved URL. Leave incompatible paths unavailable.

**Build handoff:** in a permitted Kit checkout, use the locked dependencies and the project's `npm run build` and `npm test` scripts. Check that the requested scripts, browser harness and browser binaries are actually present first. For local packaging, `npm pack` runs the build through `prepack`. Inspect the archive and test the consuming site's own production build separately. Do not run release or publication commands.

## 4. Verify the actual path

> Run only authorized local and browser checks. Record the exact Kit revision or artifact digest, host build, browser version, selected kind and test scope. Report each row below as passed, failed, blocked or not run. Include the shortest reproducible failing stage and sanitized error code, not raw payloads, private data, signed URLs or request headers. Do not claim deployment, native compatibility or end-to-end playback from a build or stub.

| Gate | Evidence to collect |
| --- | --- |
| Delivery | Cold load and reload on a nested route. Entry, worker, chunks and WASM load with correct MIME types. First handler executes. Check a missing asset fails visibly. |
| Trust | Using disposable local inputs only, verify a changed pin, invalid layout, mismatched identity, unapproved origin and unsupported kind are refused. Do not alter a real approval. |
| Contract | Valid and empty searches, selected ID through details and parts, malformed rows, oversize output, unavailable audio and wrong-kind calls. Confirm a second call does not need guest state. |
| Network | Check actual browser CORS and preflight, non-2xx responses, redirects, response ceilings and timeouts. Verify no credentials or unapproved requests are required. |
| UI lifecycle | Navigate away during load and during a call, change approval, repeat searches and test the concurrency bound. No stale rendering, leaked workers or unhandled rejections. |
| Video | Check the selected episode and audio, playback start, seek, later segments and captions. For HLS verify each variant and resource class, including initialization and range requests. Mark unverified branches explicitly. |
| Image or text | Verify page order and actual image rendering, or the correct chapter, Unicode and literal text rendering. Check first and last parts and empty states. |
| Update | Load the new reviewed bytes with matching pins, then demonstrate recovery using the prior complete approved set in an isolated environment. |

End with a decision for the tested scope only: ready for review, needs changes or blocked. Name the missing evidence and the smallest authorized next check.
