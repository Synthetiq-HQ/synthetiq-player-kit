# Synthetiq Player Kit

A free, MIT-licensed, headless JavaScript library for integrating reviewed Synthetiq modules into a website. You supply the approved package and content rights. The Kit returns structured data. Your site controls the interface and media player.

**No Kit analytics, cookies, account, app credentials, tracking pixels, telemetry, hosted resolver or media relay.** Your site, package hosts and content origins still receive ordinary network requests. Review modules, apply your own privacy policy and never send private information in search queries or module configuration.

## Start here

1. [Build a module](docs/AUTHORING.md) · Manifest fields, JavaScript handlers, ZIP layout, network bridge, compatibility, fixes and publishing checks.
2. [Integrate the Kit](docs/INTEGRATION.md) · Static hosting, vanilla JavaScript, Next.js, playback and teardown.
3. [Work with an AI assistant](docs/AI.md) · Copyable instructions, review rules and acceptance checklist.

No module catalogue, sample module or provider is included. This package is independent of the private first-party Player application and its account services.

## Build and verify

Use Node 22.23 or a compatible version, npm and desktop Chrome. From this directory:

```sh
npm ci
npm test
npm pack
```

The browser checks exercise the actual distribution with synthetic, intercepted inputs, not external media services. The local npm archive contains the ES module, type declarations, worker, versioned chunks, WebAssembly, guides and licensing. Serve the **whole** `dist/` directory on the consuming site's own origin. Installing the archive alone does not publish the worker assets.

## What the browser can do

- Load an approved HTTPS ZIP or a separately pinned manifest and script. Each site supplies the expected identity, content type, SHA-256 pins and exact allowed origins independently of the package.
- Run bounded handlers in a fresh QuickJS WebAssembly worker for video, image and text modules. No guest access to your DOM, stored account or native network bridge.
- Search, read details, list episodes or chapters, resolve compatible MP4/HLS and WebVTT references, and retrieve image or text chapters.
- Reject unsupported targets rather than silently proxying them. Resolving a URL does not prove playback, grant content rights or validate every HLS child resource. No DRM, custom authentication headers, native cookies, live-module contract or universal V9 compatibility.

The planned first-party Player Web address is [synthetiq.uk/play](https://synthetiq.uk/play/). It is not a required service or a verified public demo. The first-party app has separate local capabilities that are **not** part of this SDK.

[MIT licence](LICENSE) · [Third-party notices](THIRD_PARTY.md)
