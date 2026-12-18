// Applies the colors chosen in the popup to the ClockiShift page.
// The site's theme is built on CSS variables (--primary, --background, ...),
// so overriding those variables is enough to recolor every component.
//
// The script runs on every site, so it first checks that the page is ClockiShift
// (its <title>), wherever it's hosted. Addresses where ClockiShift was found are
// remembered, so the colors can be applied there before the page is drawn.

const STYLE_ID = "clockishift-custom-colors";
const HIGHLIGHT_ID = "clockishift-highlight";
const HOSTS_KEY = "clockishiftHosts";
const UNKNOWN_KEY = "unknownColors";
const HIGHLIGHT_COLOR = "#ff00ff";
const HIGHLIGHT_STEPS = 6;
const HIGHLIGHT_STEP_MS = 200;
// Storage changes older than the popup's last live preview would briefly undo it
const PREVIEW_GRACE_MS = 1000;

// The site switches to dark mode with a "dark" class, on <html> or on a part of the page
const LIGHT_SELECTOR = ":root:not(.dark)";
const DARK_SELECTOR = ":root.dark, .dark";

let state = null;
let isClockiShift = null; // null: not known yet
let lastPreviewAt = 0;
let reloadTimer = null;
let highlightTimer = null;

function variablesFor(name, value) {
  if (!name.startsWith(PALETTE_PREFIX)) return [[name, value]];
  const family = name.slice(PALETTE_PREFIX.length);
  return family in PALETTES ? paletteVariables(family, value) : [];
}

function declarations(entries) {
  return entries
    .flatMap(([name, value]) => variablesFor(name, value))
    .map(([name, value]) => `  --${name}: ${value} !important;`)
    .join("\n");
}

function buildCss(theme) {
  const light = declarations(changedColors(theme.light, "light"));
  const dark = declarations(changedColors(theme.dark, "dark"));
  const colors = light || dark ? `${LIGHT_SELECTOR} {\n${light}\n}\n${DARK_SELECTOR} {\n${dark}\n}` : "";
  const layout = appearanceCss(theme.appearance, (file) => browser.runtime.getURL(`fonts/${file}`));
  return [colors, layout].filter(Boolean).join("\n");
}

// Very early in the page load even <html> may not exist yet: wait for it
function whenRootReady(callback) {
  if (document.documentElement) return callback(document.documentElement);
  const observer = new MutationObserver(() => {
    if (document.documentElement) {
      observer.disconnect();
      callback(document.documentElement);
    }
  });
  observer.observe(document, { childList: true });
}

// At document_start <head> doesn't exist yet; !important makes the position irrelevant,
// except between our own two styles: the highlight must come last
function setStyle(id, css) {
  let element = document.getElementById(id);
  if (!css) return element?.remove();
  if (!element) {
    element = document.createElement("style");
    element.id = id;
  }
  element.textContent = css;
  whenRootReady((root) => {
    const parent = document.head || root;
    if (id === HIGHLIGHT_ID || !document.getElementById(HIGHLIGHT_ID)) parent.appendChild(element);
    else parent.insertBefore(element, document.getElementById(HIGHLIGHT_ID));
  });
}

function render() {
  const active = state?.enabled && isClockiShift === true;
  setStyle(STYLE_ID, active ? buildCss(state.themes[state.activeThemeId]) : "");
}

function reload() {
  loadState().then((loaded) => {
    state = loaded;
    render();
  });
}

function scheduleReload() {
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(reload, Math.max(0, lastPreviewAt + PREVIEW_GRACE_MS - Date.now()));
}

// Blinks everything that uses this color, so the user sees what a row of the popup changes
function highlight(name) {
  if (!(name in COLOR_BY_NAME)) return;
  const css = `${LIGHT_SELECTOR}, ${DARK_SELECTOR} {\n${declarations([[name, HIGHLIGHT_COLOR]])}\n}`;
  clearTimeout(highlightTimer);
  let step = 0;
  const tick = () => {
    setStyle(HIGHLIGHT_ID, step % 2 === 0 ? css : "");
    step += 1;
    if (step < HIGHLIGHT_STEPS) highlightTimer = setTimeout(tick, HIGHLIGHT_STEP_MS);
    else setStyle(HIGHLIGHT_ID, "");
  };
  tick();
}

// ---------- Colors of the site that the extension doesn't know ----------

const COLOR_VALUE = /^\s*(#[0-9a-f]{3,8}\b|(rgba?|hsla?|oklch|oklab|lch|lab|hwb|color)\()/i;
const VARIABLE_USE = /var\(\s*--([a-z0-9-]+)/gi;
const ROOT_SELECTOR = /(^|,)\s*(:root|:host|html|\.dark)\s*(,|$)/;
const TAILWIND_SHADE = /^color-([a-z]+)-\d+$/;
const IGNORED_VARIABLES = new Set(["color-black", "color-white"]);

function isKnownVariable(name) {
  if (name in COLOR_BY_NAME || IGNORED_VARIABLES.has(name)) return true;
  const shade = name.match(TAILWIND_SHADE);
  return shade !== null && shade[1] in PALETTES;
}

function collectVariables(rules, defined, used) {
  for (const rule of rules) {
    if (rule.cssRules) collectVariables(rule.cssRules, defined, used);
    if (!rule.style) continue;
    const isRoot = ROOT_SELECTOR.test(rule.selectorText ?? "");
    for (const property of rule.style) {
      const value = rule.style.getPropertyValue(property);
      // Theme definitions on :root aren't uses: only what styles the page counts
      if (isRoot && property.startsWith("--")) {
        if (COLOR_VALUE.test(value)) defined.add(property.slice(2));
        continue;
      }
      for (const [, name] of value.matchAll(VARIABLE_USE)) used.add(name);
    }
  }
}

// A color counts only if the site both defines it and uses it
function findUnknownColors() {
  const defined = new Set();
  const used = new Set();
  for (const sheet of document.styleSheets) {
    try {
      collectVariables(sheet.cssRules, defined, used);
    } catch {
      // stylesheet from another origin: its rules can't be read
    }
  }
  return [...defined].filter((name) => used.has(name) && !isKnownVariable(name)).sort();
}

async function reportUnknownColors() {
  const unknown = findUnknownColors();
  const { [UNKNOWN_KEY]: previous = [] } = await browser.storage.local.get(UNKNOWN_KEY);
  if (JSON.stringify(previous) !== JSON.stringify(unknown))
    await browser.storage.local.set({ [UNKNOWN_KEY]: unknown });
}

// ---------- Startup and updates ----------

async function rememberHost(found) {
  const { [HOSTS_KEY]: hosts = [] } = await browser.storage.local.get(HOSTS_KEY);
  const known = hosts.includes(location.host);
  if (found && !known)
    await browser.storage.local.set({ [HOSTS_KEY]: [...hosts, location.host] });
  if (!found && known)
    await browser.storage.local.set({
      [HOSTS_KEY]: hosts.filter((h) => h !== location.host),
    });
}

// On an address already known as ClockiShift, apply right away (no flash of the default colors)
Promise.all([loadState(), browser.storage.local.get(HOSTS_KEY)]).then(([loaded, local]) => {
  state = loaded;
  if (isClockiShift === null && (local[HOSTS_KEY] ?? []).includes(location.host))
    isClockiShift = true;
  render();
});

// Once the page is parsed, check its title to know for sure
document.addEventListener("DOMContentLoaded", () => {
  isClockiShift = document.title === "ClockiShift";
  render();
  rememberHost(isClockiShift);
});

// Stylesheets are all loaded by then
window.addEventListener("load", () => {
  if (isClockiShift) reportUnknownColors();
});

// Saved changes: from the popup, the keyboard shortcut or another computer
browser.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && Object.keys(changes).some(isStateKey)) scheduleReload();
});

browser.runtime.onMessage.addListener((message) => {
  if (isClockiShift !== true) return;
  switch (message.type) {
    case "preview":
      lastPreviewAt = Date.now();
      state = {
        ...state,
        enabled: message.enabled,
        activeThemeId: message.themeId,
        themes: { ...state?.themes, [message.themeId]: normalizeTheme(message.theme) },
      };
      render();
      scheduleReload();
      break;
    case "highlight":
      highlight(message.name);
      break;
    case "get-mode":
      return Promise.resolve(document.documentElement.classList.contains("dark") ? "dark" : "light");
  }
});
