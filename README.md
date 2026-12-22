# Colour Scheme Toggle

A lightweight Manifest V3 Chrome extension for toggling `prefers-color-scheme` (`dark` / `light` / `default`) on the current tab via the Chrome DevTools Protocol (`Emulation.setEmulatedMedia`). No build step, bundler, or external dependencies required.

## Features

- **Per-tab cycling:** steps through `default → dark → light → default` independently on each tab.
- **Toolbar badge and tooltip:** displays a colour-coded `D` / `L` badge and hover tooltip reflecting the current override.
- **Keyboard shortcut:** `Command+Shift+Y` on macOS or `Ctrl+Shift+Y` on Windows and Linux.
- **Service worker resilient:** persists per-tab state in `chrome.storage.session` and checks live debugger targets so MV3 worker restarts do not leave tabs out of sync.
- **Safe cleanup:** detaches the debugger cleanly when returning to `default`, handles rapid clicks with a per-tab lock, and resets state if DevTools takes over or the tab closes.

## Installation

1. Clone or download this repository.
2. Open `chrome://extensions` in Chrome (or a Chromium-based browser).
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select this folder.
5. *(Optional)* Pin **Colour Scheme Toggle** to your toolbar for quick access.

## Usage

Click the toolbar icon or press `Command+Shift+Y` (`Ctrl+Shift+Y` on Windows/Linux) to cycle the active tab's emulated `prefers-color-scheme` media feature. You can customise the shortcut at `chrome://extensions/shortcuts`.

| Badge | State | Tooltip |
| --- | --- | --- |
| *(blank)* | Default (OS / browser preference) | Toggle prefers-color-scheme (Default) |
| `D` (slate) | Dark (`prefers-color-scheme: dark`) | Colour scheme: Dark (click for Light) |
| `L` (amber) | Light (`prefers-color-scheme: light`) | Colour scheme: Light (click for Default) |

## Permissions

- **`debugger`** — attaches to the active tab solely to run `Emulation.setEmulatedMedia` and detaches once returned to `default`.
- **`storage`** — stores each tab's active scheme in `chrome.storage.session` so state survives service worker restarts.

No browsing data is collected, stored persistently, or transmitted.

## Known caveats

- **Debugging infobar:** Chrome displays a *"started debugging this browser"* banner whenever `chrome.debugger` is attached. This is expected Chromium behaviour (it can only be hidden locally by launching Chrome with `--silent-debugger-extension-api`).
- **Restricted pages:** Chrome blocks debugger attachment on internal pages (`chrome://`, Chrome Web Store, and similar) or when DevTools is already attached to the same target.
- **Cross-origin iframes (OOPIFs):** out-of-process iframes may not inherit `Emulation.setEmulatedMedia` from the top-level frame.

## Licence

Released under the [MIT Licence](LICENSE).
