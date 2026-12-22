const DEFAULT_TITLE = 'Toggle prefers-color-scheme (Default)';
const SCHEME_KEY_PREFIX = 'scheme_';

// Per-tab in-flight lock to prevent race conditions from rapid clicks or shortcuts
const pendingTabs = new Set();

/**
 * Builds the session storage key for a given tab identifier.
 *
 * Concatenates the shared prefix with the numeric tab ID so each tab stores
 * its emulated scheme independently and avoids read-modify-write races across
 * tabs. Returns the key string used by getTabScheme and setTabScheme.
 */
function getSchemeStorageKey(tabId) {
  return `${SCHEME_KEY_PREFIX}${tabId}`;
}

/**
 * Retrieves the currently emulated colour scheme for a tab.
 *
 * Reads the tab's entry from chrome.storage.session so state survives MV3
 * service worker restarts. Returns 'dark', 'light', or 'default' if no
 * override is stored. Used by toggleColorScheme to choose the next state.
 */
async function getTabScheme(tabId) {
  const key = getSchemeStorageKey(tabId);
  const result = await chrome.storage.session.get(key);
  const scheme = result[key];
  return scheme === 'dark' || scheme === 'light' ? scheme : 'default';
}

/**
 * Persists or clears the emulated colour scheme for a tab.
 *
 * Removes the tab's session storage entry when the scheme is 'default', or
 * writes the active override ('dark' or 'light') otherwise. Returns a promise
 * that resolves once storage is updated. Used by toggleColorScheme and the
 * detach and tab-removal listeners.
 */
async function setTabScheme(tabId, scheme) {
  const key = getSchemeStorageKey(tabId);
  if (scheme === 'default') {
    await chrome.storage.session.remove(key);
    return;
  }
  await chrome.storage.session.set({ [key]: scheme });
}

/**
 * Checks whether the debugger is currently attached to a tab.
 *
 * Queries chrome.debugger.getTargets and checks for an attached target with a
 * matching tab ID. Returns true if attached, or false otherwise. Used by
 * toggleColorScheme to avoid double-attaching or detaching an unattached tab.
 */
async function isDebuggerAttached(tabId) {
  const targets = await chrome.debugger.getTargets();
  return targets.some((target) => target.tabId === tabId && target.attached);
}

/**
 * Updates the toolbar badge and tooltip for a tab.
 *
 * Sets the badge text, background colour, text colour (for contrast), and
 * hover tooltip to match the active colour scheme, or clears them for
 * 'default'. Errors are swallowed safely in case the tab is closing or an
 * older Chrome build lacks setBadgeTextColor. Returns a promise that resolves
 * once the updates complete. Used by toggleColorScheme and the onDetach
 * listener.
 */
async function updateActionBadge(tabId, scheme) {
  try {
    if (scheme === 'dark') {
      await chrome.action.setBadgeText({ tabId, text: 'D' });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#1e293b' });
      await chrome.action.setBadgeTextColor({ tabId, color: '#f8fafc' });
      await chrome.action.setTitle({
        tabId,
        title: 'Colour scheme: Dark (click for Light)'
      });
      return;
    }

    if (scheme === 'light') {
      await chrome.action.setBadgeText({ tabId, text: 'L' });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#eab308' });
      await chrome.action.setBadgeTextColor({ tabId, color: '#0f172a' });
      await chrome.action.setTitle({
        tabId,
        title: 'Colour scheme: Light (click for Default)'
      });
      return;
    }

    await chrome.action.setBadgeText({ tabId, text: '' });
    await chrome.action.setTitle({ tabId, title: DEFAULT_TITLE });
  } catch {
    // Ignore errors when the tab has closed or an API method is unavailable
  }
}

/**
 * Cycles the emulated prefers-color-scheme state for a tab.
 *
 * Steps through default -> dark -> light -> default using CDP's
 * Emulation.setEmulatedMedia command, guarded by a per-tab in-flight lock.
 * Attaches or detaches the debugger based on live target state, persists the
 * active scheme in session storage, updates the toolbar badge, and cleans up
 * safely on errors. Returns a promise that resolves when the toggle completes.
 * Used as the chrome.action.onClicked handler (which also handles the
 * _execute_action keyboard shortcut).
 */
async function toggleColorScheme(tab) {
  if (!tab || !tab.id || pendingTabs.has(tab.id)) return;
  const tabId = tab.id;
  const target = { tabId };

  pendingTabs.add(tabId);

  try {
    // Cycle: default -> dark -> light -> default
    const current = await getTabScheme(tabId);
    const next = current === 'dark' ? 'light' : current === 'light' ? 'default' : 'dark';
    const attached = await isDebuggerAttached(tabId);

    if (next === 'default') {
      if (attached) {
        await chrome.debugger.sendCommand(target, 'Emulation.setEmulatedMedia', {
          features: [{ name: 'prefers-color-scheme', value: '' }]
        });
        await chrome.debugger.detach(target);
      }
      await setTabScheme(tabId, 'default');
      await updateActionBadge(tabId, 'default');
      return;
    }

    // Attach debugger only if it is not already attached to this tab
    if (!attached) {
      await chrome.debugger.attach(target, '1.3');
    }

    await chrome.debugger.sendCommand(target, 'Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: next }]
    });

    await setTabScheme(tabId, next);

    // Visual badge indicator and tooltip on the toolbar icon
    await updateActionBadge(tabId, next);
  } catch (err) {
    console.warn('Debugger error (e.g. restricted chrome:// page or DevTools open):', err);
    // Best-effort detach so a partial failure does not leave the banner open
    await chrome.debugger.detach(target).catch(() => {});
    await setTabScheme(tabId, 'default').catch(() => {});
    await updateActionBadge(tabId, 'default');
  } finally {
    pendingTabs.delete(tabId);
  }
}

// Handle toolbar button click and the _execute_action keyboard shortcut
chrome.action.onClicked.addListener(toggleColorScheme);

// Clean up state if the user dismisses the debugger banner or DevTools takes over
chrome.debugger.onDetach.addListener(async (source, reason) => {
  if (!source.tabId) return;
  await setTabScheme(source.tabId, 'default').catch(() => {});
  if (reason !== 'target_closed') {
    await updateActionBadge(source.tabId, 'default');
  }
});

// Clean up state when a tab is closed
chrome.tabs.onRemoved.addListener((tabId) => {
  pendingTabs.delete(tabId);
  setTabScheme(tabId, 'default').catch(() => {});
});
