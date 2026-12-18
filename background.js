// Keyboard shortcut to turn the colors on and off, and the toolbar badge that
// counts the site's colors this version of the extension doesn't handle yet.

const UNKNOWN_KEY = "unknownColors";
const IGNORED_KEY = "ignoredUnknownColors";

async function updateBadge() {
  const { [UNKNOWN_KEY]: unknown = [], [IGNORED_KEY]: ignored = [] } =
    await browser.storage.local.get([UNKNOWN_KEY, IGNORED_KEY]);
  const count = unknown.filter((name) => !ignored.includes(name)).length;
  browser.browserAction.setBadgeText({ text: count > 0 ? String(count) : "" });
}

browser.browserAction.setBadgeBackgroundColor({ color: "#f59e0b" });
updateBadge();

browser.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes[UNKNOWN_KEY] || changes[IGNORED_KEY])) updateBadge();
});

browser.commands.onCommand.addListener(async (command) => {
  if (command !== "toggle-colors") return;
  const state = await loadState();
  await saveSettings({ ...state, enabled: !state.enabled });
  // A first theme that only existed in memory must be saved with the settings that point to it
  const theme = state.themes[state.activeThemeId];
  await saveTheme(state.activeThemeId, theme);
});
