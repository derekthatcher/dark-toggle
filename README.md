# Colour Scheme Toggle

It takes too many steps to toggle dark/light mode. This extension adds a small button and keyboard shortcut to do just that on the actiuve tab.

Great for testing when styling sites.

A lightweight Manifest V3 Chrome extension that toggles `prefers-color-scheme` (`dark` / `light` / `default`) by rewriting CSS rules directly on the active tab — no `chrome.debugger` permission and no browser debugging banner. No build step, bundler, or external dependencies required.

## Features

- **Per-tab cycling:** steps through `default → dark → light → default` independently on each tab.
- **No debugging banner:** rewrites accessible CSS rules via `activeTab` and `scripting` instead of attaching `chrome.debugger`.
- **Broad CSS coverage:** handles `@media`, `@import`, nested CSS rules (`@supports`, `@layer`, `@container`, native nesting), `adoptedStyleSheets`, `<link>` / `<style>` / `<source>` `media` attributes, and pages declaring `color-scheme: light dark` (including `light-dark()`).
- **Toolbar badge and tooltip:** displays a colour-coded `D` / `L` badge and hover tooltip reflecting the current override, noting when no accessible `prefers-color-scheme` rules were found.
- **Keyboard shortcut:** `Command+Shift+Y` on macOS or `Ctrl+Shift+Y` on Windows and Linux.
- **Service worker resilient:** persists per-tab state in `chrome.storage.session`, guards rapid clicks with a per-tab lock, and resets automatically when a tab reloads or navigates.

## Installation

1. Clone or download this repository.
2. Open `chrome://extensions` in Chrome (or a Chromium-based browser).
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select this folder.
5. *(Optional)* Pin **Colour Scheme Toggle** to your toolbar for quick access.

## Usage

Click the toolbar icon or press `Command+Shift+Y` (`Ctrl+Shift+Y` on Windows/Linux) to cycle the active tab's `prefers-color-scheme` rules. You can customise the shortcut at `chrome://extensions/shortcuts`.

| Badge | State | Tooltip |
| --- | --- | --- |
| *(blank)* | Default (OS / browser preference) | Toggle prefers-color-scheme (Default) |
| `D` (slate) | Dark (`prefers-color-scheme: dark`) | Colour scheme: Dark (click for Light) |
| `L` (amber) | Light (`prefers-color-scheme: light`) | Colour scheme: Light (click for Default) |

## Permissions

- **`activeTab`** — grants temporary access to the active tab only when you click the toolbar icon or press the shortcut.
- **`scripting`** — injects `content.js` on demand to rewrite and restore `prefers-color-scheme` rules on the active tab.
- **`storage`** — stores each tab's active scheme in `chrome.storage.session` so state survives service worker restarts.

No browsing data is collected, stored persistently, or transmitted.

## Known caveats

- **Cross-origin stylesheets:** stylesheets served from another origin without CORS headers cannot be read or modified via CSSOM (`SecurityError`), so rules inside them remain unchanged.
- **JavaScript theme detection:** sites that read `window.matchMedia('(prefers-color-scheme: dark)')` in JS rather than relying on CSS rules are unaffected.
- **Restricted pages:** Chrome blocks script injection on internal pages (`chrome://`, Chrome Web Store, and similar).
- **Navigation and reload:** reloading or navigating a tab discards the injected CSSOM changes, so the extension automatically resets that tab back to `default`.

## Licence

Released under the [MIT Licence](LICENSE).
