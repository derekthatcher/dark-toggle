# Colour Scheme Toggle
It takes too many steps to toggle dark/light mode. This extension adds a small button and keyboard shortcut to cycle modes on the active tab.

A minimal Manifest V3 Chrome extension that toggles `prefers-color-scheme` and Chromium's Automatic Dark Mode on the active tab via the Chrome DevTools Protocol (`chrome.debugger`). It automatically detaches the moment you switch to another tab, with no build step or dependencies.

## Features

- **Active-tab only:** attaches to a single tab at a time and automatically detaches when you switch tabs.
- **Four-state cycle:** `default → dark → auto-dark → light → default`.
- **Works everywhere:** uses CDP emulation (`Emulation.setEmulatedMedia` and `Emulation.setAutoDarkModeOverride`), so cross-origin stylesheets, `window.matchMedia`, Shadow DOM, and iframes all respond.
- **Toolbar badge and tooltip:** shows `D`, `A`, or `L` to indicate the active mode.
- **Keyboard shortcut:** `Command+Shift+Y` on macOS or `Ctrl+Shift+Y` on Windows and Linux.

## Installation

1. Clone or download this repository.
2. Open `chrome://extensions` in Chrome (or a Chromium-based browser).
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select this folder.
5. *(Optional)* Pin **Colour Scheme Toggle** to your toolbar for quick access.

## Usage

Click the toolbar icon or press `Command+Shift+Y` (`Ctrl+Shift+Y` on Windows/Linux) to cycle modes on the active tab. You can customise the shortcut at `chrome://extensions/shortcuts`.

| Badge | Mode | Behaviour |
| --- | --- | --- |
| *(blank)* | Default | OS / browser preference (debugger detached) |
| `D` (slate) | Dark | `prefers-color-scheme: dark` only |
| `A` (violet) | Auto Dark | Chrome's Automatic Dark Mode (`Emulation.setAutoDarkModeOverride`) |
| `L` (amber) | Light | `prefers-color-scheme: light` only |

Switching to another tab automatically resets emulation and detaches the debugger.

## Permissions

- **`debugger`** — attaches to the active tab solely to toggle `Emulation.setEmulatedMedia` and `Emulation.setAutoDarkModeOverride`, detaching on `default` or tab switch.

No browsing data is collected, stored, or transmitted.

## Known caveats

- **Debugging infobar:** Chrome displays a *"started debugging this browser"* banner while the debugger is attached. Because the extension auto-detaches on tab switch and on `default`, the banner only shows while a mode is active on the current tab. (It can only be suppressed locally with `--silent-debugger-extension-api`.)
- **Restricted pages:** Chrome blocks debugger attachment on internal pages (`chrome://`, Chrome Web Store, and similar).
- **DevTools conflict:** attaching fails if DevTools is already open and debugging the same tab.

## Licence

Released under the [MIT Licence](LICENSE).
