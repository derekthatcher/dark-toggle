// Guard against duplicate listener registration if re-injected in the same world
if (!globalThis.__colourSchemeToggleLoaded) {
  globalThis.__colourSchemeToggleLoaded = true;

  // Separate regexes so .test() is never affected by global lastIndex state
  const HAS_PREFERS_SCHEME = /\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/i;
  const REPLACE_PREFERS_SCHEME = /\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/gi;

  // Preserve original media queries and attributes so 'default' restores cleanly
  const originalMediaLists = new WeakMap();
  const originalMediaAttrs = new WeakMap();

  // Lazily captured before the first override is applied
  let pageSupportsDualColorScheme = null;
  let originalRootColorScheme = null;

  /**
   * Rewrites prefers-color-scheme conditions inside a media query string.
   *
   * Replaces matching conditions with (min-width: 0px) so they always apply,
   * and opposite conditions with (min-width: 999999px) so they never apply.
   * Using valid CSS length queries preserves compound expressions such as
   * "screen and (...)" and "not (...)". Returns the original text unchanged
   * for 'default', or the rewritten string otherwise. Used by
   * applyToMediaList and applyToMediaElements.
   */
  function rewriteMediaText(originalText, targetScheme) {
    if (targetScheme === 'default') return originalText;
    return originalText.replace(REPLACE_PREFERS_SCHEME, (_match, scheme) => {
      return scheme.toLowerCase() === targetScheme
        ? '(min-width: 0px)'
        : '(min-width: 999999px)';
    });
  }

  /**
   * Updates or restores a CSSOM MediaList containing prefers-color-scheme.
   *
   * Caches the pristine mediaText in originalMediaLists the first time a
   * matching MediaList is encountered, rewrites it for the requested scheme,
   * and restores and forgets the entry when returning to 'default'. Returns 1
   * if the MediaList matched prefers-color-scheme, or 0 otherwise. Used by
   * walkRuleList and walkStyleSheet.
   */
  function applyToMediaList(mediaList, targetScheme) {
    if (!mediaList || typeof mediaList.mediaText !== 'string') return 0;

    let original = originalMediaLists.get(mediaList);
    if (original === undefined) {
      if (targetScheme === 'default' || !HAS_PREFERS_SCHEME.test(mediaList.mediaText)) {
        return 0;
      }
      original = mediaList.mediaText;
      originalMediaLists.set(mediaList, original);
    }

    const nextText = rewriteMediaText(original, targetScheme);
    if (mediaList.mediaText !== nextText) {
      mediaList.mediaText = nextText;
    }

    if (targetScheme === 'default') {
      originalMediaLists.delete(mediaList);
    }

    return 1;
  }

  /**
   * Updates or restores media attributes on stylesheet and source elements.
   *
   * Scans <link rel~="stylesheet" media>, <style media>, and <source media>
   * elements, caching each original media attribute in originalMediaAttrs
   * before rewriting it. Restores and forgets cached entries when returning to
   * 'default'. Returns the number of matched elements. Used by
   * applyColourScheme.
   */
  function applyToMediaElements(targetScheme) {
    const elements = document.querySelectorAll(
      'link[rel~="stylesheet"][media], style[media], source[media]'
    );
    let matched = 0;

    for (const element of elements) {
      let original = originalMediaAttrs.get(element);
      if (original === undefined) {
        const currentAttr = element.getAttribute('media');
        if (
          targetScheme === 'default' ||
          currentAttr === null ||
          !HAS_PREFERS_SCHEME.test(currentAttr)
        ) {
          continue;
        }
        original = currentAttr;
        originalMediaAttrs.set(element, original);
      }

      const nextText = rewriteMediaText(original, targetScheme);
      if (element.getAttribute('media') !== nextText) {
        element.setAttribute('media', nextText);
      }

      if (targetScheme === 'default') {
        originalMediaAttrs.delete(element);
      }

      matched += 1;
    }

    return matched;
  }

  /**
   * Recursively walks CSS rules to rewrite prefers-color-scheme conditions.
   *
   * Handles CSSMediaRule, CSSImportRule (including nested imported sheets),
   * and grouping or nested rules with cssRules (@media, @supports, @layer,
   * @container, and native CSS nesting). Returns the count of matched rules
   * found within this rule list. Used by walkStyleSheet.
   */
  function walkRuleList(cssRules, targetScheme, visitedSheets) {
    let matched = 0;

    for (const rule of cssRules) {
      if (rule.media) {
        matched += applyToMediaList(rule.media, targetScheme);
      }

      if (rule.styleSheet) {
        matched += walkStyleSheet(rule.styleSheet, targetScheme, visitedSheets);
      }

      if (rule.cssRules && rule.cssRules.length > 0) {
        matched += walkRuleList(rule.cssRules, targetScheme, visitedSheets);
      }
    }

    return matched;
  }

  /**
   * Walks a single stylesheet and its accessible CSS rules.
   *
   * Tracks visited sheets to avoid cycles across @import chains, rewrites
   * sheet.media directly only when there is no ownerNode (so DOM media
   * attributes are not processed twice), and ignores cross-origin
   * SecurityError exceptions when reading cssRules. Returns the count of
   * matched rules in this sheet. Used by applyColourScheme and walkRuleList.
   */
  function walkStyleSheet(sheet, targetScheme, visitedSheets) {
    if (!sheet || visitedSheets.has(sheet)) return 0;
    visitedSheets.add(sheet);

    let matched = 0;

    if (!sheet.ownerNode && sheet.media) {
      matched += applyToMediaList(sheet.media, targetScheme);
    }

    try {
      if (sheet.cssRules && sheet.cssRules.length > 0) {
        matched += walkRuleList(sheet.cssRules, targetScheme, visitedSheets);
      }
    } catch {
      // Cross-origin stylesheets without CORS headers throw SecurityError
    }

    return matched;
  }

  /**
   * Detects whether the page opts into both light and dark colour schemes.
   *
   * Checks <meta name="color-scheme"> tags and the root element's computed
   * color-scheme property for both "light" and "dark" keywords. Returns true
   * when dual-scheme support is declared, or false otherwise. Used by
   * updateRootColorScheme to support light-dark() and browser UI theming.
   */
  function detectDualColorSchemeSupport() {
    const hasBoth = (value) => /\blight\b/i.test(value) && /\bdark\b/i.test(value);

    const metaTags = document.querySelectorAll('meta[name="color-scheme"]');
    for (const meta of metaTags) {
      if (hasBoth(meta.getAttribute('content') || '')) {
        return true;
      }
    }

    const computed = getComputedStyle(document.documentElement).colorScheme || '';
    return hasBoth(computed);
  }

  /**
   * Applies or restores the root color-scheme override when supported.
   *
   * Lazily records whether the page supports both light and dark schemes and
   * captures any existing inline color-scheme style before making changes.
   * Uses CSSOM style.setProperty so strict CSP style-src rules are respected.
   * Returns true if an override is actively applied, or false otherwise. Used
   * by applyColourScheme.
   */
  function updateRootColorScheme(targetScheme) {
    const rootStyle = document.documentElement.style;

    if (pageSupportsDualColorScheme === null) {
      if (targetScheme === 'default') return false;
      pageSupportsDualColorScheme = detectDualColorSchemeSupport();
      originalRootColorScheme = {
        value: rootStyle.getPropertyValue('color-scheme'),
        priority: rootStyle.getPropertyPriority('color-scheme')
      };
    }

    if (!pageSupportsDualColorScheme) return false;

    if (targetScheme === 'default') {
      if (originalRootColorScheme && originalRootColorScheme.value) {
        rootStyle.setProperty(
          'color-scheme',
          originalRootColorScheme.value,
          originalRootColorScheme.priority
        );
      } else {
        rootStyle.removeProperty('color-scheme');
      }
      return false;
    }

    rootStyle.setProperty('color-scheme', targetScheme, 'important');
    return true;
  }

  /**
   * Applies a colour scheme override across the active document.
   *
   * Rewrites matching DOM media attributes, document stylesheets, adopted
   * stylesheets, and (when declared) the root color-scheme property. Returns
   * an object containing ok, matchedRules, and usedColorScheme so the service
   * worker can update the toolbar tooltip accordingly. Used by the
   * chrome.runtime.onMessage listener.
   */
  function applyColourScheme(targetScheme) {
    const visitedSheets = new Set();
    let matchedRules = applyToMediaElements(targetScheme);

    for (const sheet of document.styleSheets) {
      matchedRules += walkStyleSheet(sheet, targetScheme, visitedSheets);
    }

    if (document.adoptedStyleSheets) {
      for (const sheet of document.adoptedStyleSheets) {
        matchedRules += walkStyleSheet(sheet, targetScheme, visitedSheets);
      }
    }

    const usedColorScheme = updateRootColorScheme(targetScheme);
    return { ok: true, matchedRules, usedColorScheme };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== 'SET_COLOUR_SCHEME') return;
    sendResponse(applyColourScheme(message.scheme));
  });
}
