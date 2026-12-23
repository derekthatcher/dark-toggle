const MODES = ['default', 'dark', 'auto-dark', 'light'];

const BADGES = {
  default: {
    text: '',
    title: 'Toggle colour scheme (Default)'
  },
  dark: {
    text: 'D',
    bg: '#1e293b',
    fg: '#f8fafc',
    title: 'Dark — prefers-color-scheme (click for Auto Dark)'
  },
  'auto-dark': {
    text: 'A',
    bg: '#6d28d9',
    fg: '#f8fafc',
    title: 'Auto Dark — forced dark mode (click for Light)'
  },
  light: {
    text: 'L',
    bg: '#eab308',
    fg: '#0f172a',
    title: 'Light — prefers-color-scheme (click for Default)'
  }
};

let activeTabId = null;
let activeMode = 'default';
let busy = false;

/**
 * Updates the toolbar badge and tooltip for a tab.
 *
 * Reads the label, colours, and tooltip text for the given mode from BADGES
 * and applies them to the toolbar button, swallowing errors if the tab has
 * closed or an older Chrome build lacks setBadgeTextColor. Returns a promise
 * that resolves when updates finish. Used by apply, detach, and event
 * handlers.
 */
async function updateBadge(tabId, mode) {
  const { text, bg, fg, title } = BADGES[mode];
  try {
    await chrome.action.setBadgeText({ tabId, text });
    await chrome.action.setTitle({ tabId, title });
    if (bg) {
      await chrome.action.setBadgeBackgroundColor({ tabId, color: bg });
      await chrome.action.setBadgeTextColor({ tabId, color: fg });
    }
  } catch {
    // Ignore errors when the tab has closed or an API method is unavailable
  }
}

/**
 * Attaches the debugger if needed and applies a colour scheme mode.
 *
 * Checks live debugger targets before attaching to avoid double-attach
 * errors, then resets the opposite emulation setting and enables either
 * prefers-color-scheme ('dark' or 'light') or Chrome's Automatic Dark Mode
 * ('auto-dark'). Returns a promise that resolves once CDP commands complete.
 * Used by toggleMode.
 */
async function applyMode(tabId, mode) {
  const target = { tabId };
  const targets = await chrome.debugger.getTargets();
  const attached = targets.some((entry) => entry.tabId === tabId && entry.attached);

  if (!attached) {
    await chrome.debugger.attach(target, '1.3');
  }

  if (mode === 'auto-dark') {
    await chrome.debugger.sendCommand(target, 'Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: '' }]
    });
    await chrome.debugger.sendCommand(target, 'Emulation.setAutoDarkModeOverride', {
      enabled: true
    });
    return;
  }

  await chrome.debugger.sendCommand(target, 'Emulation.setAutoDarkModeOverride', {});
  await chrome.debugger.sendCommand(target, 'Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: mode }]
  });
}

/**
 * Resets emulation and detaches the debugger from the active tab.
 *
 * Clears tracked tab state immediately to prevent re-entry, runs best-effort
 * CDP resets and detaches, and optionally clears the toolbar badge. Returns a
 * promise that resolves once cleanup completes. Used by toggleMode and the
 * tabs.onActivated listener.
 */
async function detachActiveTab(clearBadge = true) {
  if (activeTabId === null) return;
  const tabId = activeTabId;
  const target = { tabId };

  activeTabId = null;
  activeMode = 'default';

  await chrome.debugger.sendCommand(target, 'Emulation.setAutoDarkModeOverride', {}).catch(() => {});
  await chrome.debugger.sendCommand(target, 'Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: '' }]
  }).catch(() => {});
  await chrome.debugger.detach(target).catch(() => {});

  if (clearBadge) {
    await updateBadge(tabId, 'default');
  }
}

/**
 * Cycles the colour scheme mode for the clicked or active tab.
 *
 * Guards against overlapping clicks with busy, detaches any previously active
 * tab first so only one tab is ever attached, and steps through
 * default -> dark -> auto-dark -> light -> default. Cleans up safely if a
 * restricted page or open DevTools session rejects attachment. Returns a
 * promise that resolves when toggling finishes. Used as the
 * chrome.action.onClicked handler (and _execute_action shortcut).
 */
async function toggleMode(tab) {
  if (!tab || !tab.id || busy) return;
  busy = true;

  try {
    if (activeTabId !== null && activeTabId !== tab.id) {
      await detachActiveTab();
    }

    const current = activeTabId === tab.id ? activeMode : 'default';
    const next = MODES[(MODES.indexOf(current) + 1) % MODES.length];

    if (next === 'default') {
      await detachActiveTab();
      return;
    }

    await applyMode(tab.id, next);
    activeTabId = tab.id;
    activeMode = next;
    await updateBadge(tab.id, next);
  } catch (err) {
    console.warn('Debugger error (e.g. restricted chrome:// page or DevTools open):', err);
    await chrome.debugger.detach({ tabId: tab.id }).catch(() => {});
    if (activeTabId === tab.id) {
      activeTabId = null;
      activeMode = 'default';
    }
    await updateBadge(tab.id, 'default');
  } finally {
    busy = false;
  }
}

// Handle toolbar click and the _execute_action keyboard shortcut
chrome.action.onClicked.addListener(toggleMode);

// Auto-detach immediately when switching to another tab
chrome.tabs.onActivated.addListener(({ tabId }) => {
  if (activeTabId !== null && activeTabId !== tabId) {
    detachActiveTab();
  }
});

// Clear state if the user dismisses the debugger banner or DevTools takes over
chrome.debugger.onDetach.addListener((source, reason) => {
  if (source.tabId !== activeTabId) return;
  activeTabId = null;
  activeMode = 'default';
  if (reason !== 'target_closed') {
    updateBadge(source.tabId, 'default');
  }
});

// Clear state if the active tab is closed
chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabId !== activeTabId) return;
  activeTabId = null;
  activeMode = 'default';
});
