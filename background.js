const DEFAULT_TITLE = 'Toggle prefers-color-scheme (Default)';
const SCHEME_KEY_PREFIX = 'scheme_';

// Per-tab in-flight lock to prevent race conditions from rapid clicks or shortcuts
const pendingTabs = new Set();

/**
 * Builds the session storage key for a given tab identifier.
 *
 * Concatenates the shared prefix with the numeric tab ID so each tab stores
 * its active scheme independently and avoids read-modify-write races across
 * tabs. Returns the key string used by getTabScheme and setTabScheme.
 */
function getSchemeStorageKey(tabId) {
  return `${SCHEME_KEY_PREFIX}${tabId}`;
}

/**
 * Retrieves the currently applied colour scheme for a tab.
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
 * Persists or clears the applied colour scheme for a tab.
 *
 * Removes the tab's session storage entry when the scheme is 'default', or
 * writes the active override ('dark' or 'light') otherwise. Returns a promise
 * that resolves once storage is updated. Used by toggleColorScheme and the
 * tab lifecycle listeners.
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
 * Sends a colour scheme change to a tab, injecting content.js if needed.
 *
 * Attempts to message the already-injected content script first; if no
 * receiver is present on the tab, injects content.js via chrome.scripting and
 * retries once. Returns the response object containing ok, matchedRules, and
 * usedColorScheme. Used by toggleColorScheme.
 */
async function sendSchemeToTab(tabId, scheme) {
  const message = { type: 'SET_COLOUR_SCHEME', scheme };

  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js']
    });
    return await chrome.tabs.sendMessage(tabId, message);
  }
}

/**
 * Updates the toolbar badge and tooltip for a tab.
 *
 * Sets the badge text, background colour, text colour (for contrast), and
 * hover tooltip to match the active colour scheme, or clears them for
 * 'default'. Adds a note to the tooltip when no accessible
 * prefers-color-scheme rules or dual color-scheme support were found. Errors
 * are swallowed safely in case the tab is closing or an older Chrome build
 * lacks setBadgeTextColor. Returns a promise that resolves once complete.
 * Used by toggleColorScheme and the tabs.onUpdated listener.
 */
async function updateActionBadge(tabId, scheme, details) {
  try {
    const noRulesFound =
      details && details.matchedRules === 0 && !details.usedColorScheme;

    if (scheme === 'dark') {
      await chrome.action.setBadgeText({ tabId, text: 'D' });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#1e293b' });
      await chrome.action.setBadgeTextColor({ tabId, color: '#f8fafc' });
      await chrome.action.setTitle({
        tabId,
        title: noRulesFound
          ? 'Colour scheme: Dark — no accessible prefers-color-scheme rules found (click for Light)'
          : 'Colour scheme: Dark (click for Light)'
      });
      return;
    }

    if (scheme === 'light') {
      await chrome.action.setBadgeText({ tabId, text: 'L' });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#eab308' });
      await chrome.action.setBadgeTextColor({ tabId, color: '#0f172a' });
      await chrome.action.setTitle({
        tabId,
        title: noRulesFound
          ? 'Colour scheme: Light — no accessible prefers-color-scheme rules found (click for Default)'
          : 'Colour scheme: Light (click for Default)'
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
 * Cycles the prefers-color-scheme override for the active tab.
 *
 * Steps through default -> dark -> light -> default by rewriting CSS rules
 * inside the active tab via content.js, guarded by a per-tab in-flight lock.
 * Persists the active scheme in session storage, updates the toolbar badge,
 * and cleans up safely on errors such as restricted chrome:// or Web Store
 * pages. Returns a promise that resolves when the toggle completes. Used as
 * the chrome.action.onClicked handler (which also handles the _execute_action
 * keyboard shortcut).
 */
async function toggleColorScheme(tab) {
  if (!tab || !tab.id || pendingTabs.has(tab.id)) return;
  const tabId = tab.id;

  pendingTabs.add(tabId);

  try {
    // Cycle: default -> dark -> light -> default
    const current = await getTabScheme(tabId);
    const next = current === 'dark' ? 'light' : current === 'light' ? 'default' : 'dark';
    const result = await sendSchemeToTab(tabId, next);

    await setTabScheme(tabId, next);

    // Visual badge indicator and tooltip on the toolbar icon
    await updateActionBadge(tabId, next, result);
  } catch (err) {
    console.warn('Unable to toggle colour scheme (e.g. restricted chrome:// or Web Store page):', err);
    await setTabScheme(tabId, 'default').catch(() => {});
    await updateActionBadge(tabId, 'default');
  } finally {
    pendingTabs.delete(tabId);
  }
}

// Handle toolbar button click and the _execute_action keyboard shortcut
chrome.action.onClicked.addListener(toggleColorScheme);

// Reset state on navigation or reload because injected CSSOM changes are discarded
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status !== 'loading') return;
  pendingTabs.delete(tabId);
  setTabScheme(tabId, 'default').catch(() => {});
  updateActionBadge(tabId, 'default');
});

// Clean up state when a tab is closed
chrome.tabs.onRemoved.addListener((tabId) => {
  pendingTabs.delete(tabId);
  setTabScheme(tabId, 'default').catch(() => {});
});
