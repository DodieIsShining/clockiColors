// Themes and settings live in storage.sync, so they follow the user's Firefox account.
// Each theme is its own item to stay under the 8 KB per item limit of storage.sync.
//   "settings"     { enabled, activeThemeId, themeOrder }
//   "theme-<id>"   { name, light: { name: color }, dark: { name: color }, appearance }
// Version 1.3 kept a single set of colors in storage.local; it becomes the first theme.

const SETTINGS_KEY = "settings";
const THEME_PREFIX = "theme-";
const FIRST_THEME_ID = "default";
const THEME_NAME_MAX = 40;

function normalizeTheme(theme) {
  const name = typeof theme?.name === "string" ? theme.name.trim().slice(0, THEME_NAME_MAX) : "";
  return {
    name: name || "Thème",
    light: cleanColors(theme?.light),
    dark: cleanColors(theme?.dark),
    appearance: normalizeAppearance(theme?.appearance),
  };
}

function firstState(colors, enabled) {
  return {
    enabled,
    activeThemeId: FIRST_THEME_ID,
    themeOrder: [FIRST_THEME_ID],
    themes: { [FIRST_THEME_ID]: normalizeTheme({ name: "Mon thème", light: colors }) },
  };
}

async function migrateFromLocal() {
  const old = await browser.storage.local.get(["colors", "enabled"]);
  const state = firstState(old.colors, old.enabled ?? true);
  // Without old colors nothing is written: on a new computer the synced themes may still be on their way
  if (old.colors || old.enabled !== undefined) {
    await saveSettings(state);
    await saveTheme(FIRST_THEME_ID, state.themes[FIRST_THEME_ID]);
    await browser.storage.local.remove(["colors", "enabled"]);
  }
  return state;
}

async function loadState() {
  const data = await browser.storage.sync.get(null);
  const settings = data[SETTINGS_KEY];
  if (!settings) return migrateFromLocal();

  const themeOrder = (Array.isArray(settings.themeOrder) ? settings.themeOrder : []).filter(
    (id) => typeof id === "string" && data[THEME_PREFIX + id],
  );
  if (themeOrder.length === 0) return firstState({}, settings.enabled ?? true);

  const themes = Object.fromEntries(
    themeOrder.map((id) => [id, normalizeTheme(data[THEME_PREFIX + id])]),
  );
  return {
    enabled: settings.enabled ?? true,
    activeThemeId: themeOrder.includes(settings.activeThemeId) ? settings.activeThemeId : themeOrder[0],
    themeOrder,
    themes,
  };
}

function saveSettings({ enabled, activeThemeId, themeOrder }) {
  return browser.storage.sync.set({ [SETTINGS_KEY]: { enabled, activeThemeId, themeOrder } });
}

function saveTheme(id, theme) {
  return browser.storage.sync.set({ [THEME_PREFIX + id]: theme });
}

function removeTheme(id) {
  return browser.storage.sync.remove(THEME_PREFIX + id);
}

function isStateKey(key) {
  return key === SETTINGS_KEY || key.startsWith(THEME_PREFIX);
}
