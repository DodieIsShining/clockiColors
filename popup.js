// Popup: one color per CSS variable of the site, for each theme and each mode (light, dark).
// Only the colors that differ from what they'd be anyway are stored. Changes are sent to the
// open ClockiShift tabs right away, and saved to storage.sync a moment later.
//
// The picker is drawn inside the popup (sliders + hex field) instead of using
// <input type="color">: Firefox closes the popup as soon as the system color
// dialog takes focus, and the chosen color is then lost. Importing works by pasting
// text instead of choosing a file for the same reason.

const HEX = /^#?([0-9a-f]{6})$/i;
const UNDO_KEY = "undo";
const UNDO_LIMIT = 30;
// Changes to the same color closer together than this are undone in one step (a slider drag)
const UNDO_GROUP_MS = 800;
const SAVE_DELAY_MS = 250;
const HOVER_DELAY_MS = 250;
const HIGHLIGHT_COOLDOWN_MS = 1500;
const MIN_CONTRAST = 4.5;
const DELETE_CONFIRM_MS = 3000;
const EXPORT_FORMAT = "clockishift-colors";
const UNKNOWN_KEY = "unknownColors";
const IGNORED_KEY = "ignoredUnknownColors";
const MODE_NAMES = { light: "clair", dark: "sombre" };

let state = null;
let mode = "light";
let openEditor = null; // { name, h, s, l } of the color being edited
let undoStack = [];
let lastChange = { key: null, at: 0 };
let saveTimer = null;
let hoverTimer = null;
let lastHighlight = { name: null, at: 0 };
let unknownColors = [];
let ignoredColors = [];
let searching = false;

const $ = (id) => document.getElementById(id);

// ---------- Color conversions ----------

function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) / 255,
    g = ((n >> 8) & 255) / 255,
    b = (n & 255) / 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: l * 100 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
}

function hslToHex(h, s, l) {
  s /= 100;
  l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return (
    "#" +
    [f(0), f(8), f(4)]
      .map((x) =>
        Math.round(x * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

// WCAG relative luminance and contrast ratio
function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

// ---------- State ----------

function theme() {
  return state.themes[state.activeThemeId];
}

function overrides() {
  return theme()[mode];
}

function resolved() {
  return resolveColors(overrides(), mode);
}

function showStatus(message) {
  $("status").textContent = message;
  $("status").hidden = !message;
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = null;
  return Promise.all([saveSettings(state), saveTheme(state.activeThemeId, theme())])
    .then(() => showStatus(""))
    .catch(() =>
      showStatus(
        "Impossible d'enregistrer : l'espace de synchronisation de Firefox est plein. Supprimez un thème.",
      ),
    );
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, SAVE_DELAY_MS);
}

// Every open ClockiShift tab follows the popup live, without waiting for the save
async function broadcast() {
  const message = {
    type: "preview",
    themeId: state.activeThemeId,
    theme: theme(),
    enabled: state.enabled,
  };
  for (const tab of await browser.tabs.query({}))
    browser.tabs.sendMessage(tab.id, message).catch(() => {});
}

function changed() {
  refresh();
  broadcast();
  scheduleSave();
}

// ---------- Undo ----------

function saveUndo() {
  browser.storage.local.set({ [UNDO_KEY]: undoStack });
}

function pushUndo() {
  undoStack.push({ themeId: state.activeThemeId, theme: structuredClone(theme()) });
  if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  saveUndo();
}

function rememberBeforeChange(key) {
  const now = Date.now();
  if (key !== lastChange.key || now - lastChange.at > UNDO_GROUP_MS) pushUndo();
  lastChange = { key, at: now };
}

function canUndo() {
  return undoStack.some((entry) => entry.themeId === state.activeThemeId);
}

function undo() {
  const index = undoStack.findLastIndex((entry) => entry.themeId === state.activeThemeId);
  if (index === -1) return;
  const [entry] = undoStack.splice(index, 1);
  state.themes[entry.themeId] = normalizeTheme(entry.theme);
  lastChange = { key: null, at: 0 };
  saveUndo();
  syncEditor();
  changed();
}

// ---------- Changing colors ----------

function setColor(name, value) {
  rememberBeforeChange(name);
  const color = value.toLowerCase();
  if (color === inheritedColor(name, mode, resolved())) delete overrides()[name];
  else overrides()[name] = color;
  changed();
}

function setAppearance(key, value) {
  rememberBeforeChange(`appearance-${key}`);
  theme().appearance = { ...theme().appearance, [key]: value };
  changed();
}

function resetColor(name) {
  rememberBeforeChange(`reset-${name}`);
  delete overrides()[name];
  syncEditor();
  changed();
}

// Puts the sliders of the open editor back on the color after an outside change (reset, undo)
function syncEditor() {
  if (openEditor) Object.assign(openEditor, hexToHsl(resolved()[openEditor.name]));
}

// ---------- Rendering ----------

function refreshColors() {
  const colors = resolved();
  const preview = $("preview");
  for (const { name, contrastWith } of ALL_COLORS) {
    const color = colors[name];
    const own = name in overrides();
    preview.style.setProperty(`--${name}`, state.enabled ? color : defaultColor(name, mode));
    $(`chip-${name}`).style.background = color;
    $(`reset-${name}`).hidden = !own;

    const source = linkSource(name, mode);
    const link = $(`link-${name}`);
    link.hidden = own || !source;
    if (source) link.title = `Suit « ${COLOR_BY_NAME[source].label} » tant que vous ne la changez pas`;

    const warning = $(`warning-${name}`);
    warning.hidden = true;
    if (contrastWith) {
      const background = colors[contrastWith];
      const touched =
        color !== defaultColor(name, mode) || background !== defaultColor(contrastWith, mode);
      const ratio = contrast(color, background);
      if (touched && ratio < MIN_CONTRAST) {
        warning.hidden = false;
        warning.title = `Contraste faible avec « ${COLOR_BY_NAME[contrastWith].label} » : ${ratio.toFixed(1).replace(".", ",")}:1 (4,5:1 conseillé)`;
        warning.setAttribute("aria-label", warning.title);
      }
    }
  }
  COLOR_GROUPS.forEach((group, index) => {
    const count = group.colors.filter((color) => color.name in overrides()).length;
    $(`count-${index}`).textContent =
      count > 0 ? `${count} modifiée${count > 1 ? "s" : ""}` : "";
  });
}

function refreshThemes() {
  const select = $("theme-select");
  select.replaceChildren(
    ...state.themeOrder.map((id) => new Option(state.themes[id].name, id, false, id === state.activeThemeId)),
  );
  $("theme-delete").disabled = state.themeOrder.length === 1;
}

function refreshUnknown() {
  const visible = unknownColors.filter((name) => !ignoredColors.includes(name));
  $("unknown").hidden = visible.length === 0;
  $("unknown-text").textContent =
    visible.length === 1
      ? "Le site utilise une couleur que cette version de l'extension ne gère pas encore :"
      : `Le site utilise ${visible.length} couleurs que cette version de l'extension ne gère pas encore :`;
  $("unknown-list").replaceChildren(
    ...visible.map((name) => {
      const item = document.createElement("li");
      const code = document.createElement("code");
      code.textContent = `--${name}`;
      item.appendChild(code);
      return item;
    }),
  );
}

function refreshAppearance() {
  const appearance = theme().appearance;
  $("range-spacing").value = appearance.spacing;
  $("value-spacing").textContent = describeScale(appearance.spacing, "compact", "aéré");
  $("range-textSize").value = appearance.textSize;
  $("value-textSize").textContent = describeScale(appearance.textSize, "plus petit", "plus grand");
  $("select-font").value = appearance.font;
  for (const key of Object.keys(DEFAULT_APPEARANCE))
    $(`reset-${key}`).hidden = appearance[key] === DEFAULT_APPEARANCE[key];
  const count = Object.keys(DEFAULT_APPEARANCE).filter(
    (key) => appearance[key] !== DEFAULT_APPEARANCE[key],
  ).length;
  $("count-appearance").textContent = count > 0 ? `${count} modifié${count > 1 ? "s" : ""}` : "";
}

function describeScale(value, smaller, larger) {
  const percent = `${Math.round(value * 100)} %`;
  if (value < 1) return `${percent}, ${smaller}`;
  if (value > 1) return `${percent}, ${larger}`;
  return `${percent}, normal`;
}

function refresh() {
  refreshColors();
  refreshAppearance();
  refreshThemes();
  refreshUnknown();
  for (const button of document.querySelectorAll(".mode"))
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  $("reset-all").textContent = `Tout réinitialiser (mode ${MODE_NAMES[mode]})`;
  $("reset-all").disabled = Object.keys(overrides()).length === 0;
  $("undo").disabled = !canUndo();
  $("enabled").checked = state.enabled;
  document.body.classList.toggle("disabled", !state.enabled);
  for (const id of ["groups", "search"]) $(id).inert = !state.enabled;
  document.querySelector(".footer-row").inert = !state.enabled;
  $("reset-all").inert = !state.enabled;
  refreshEditor();
}

function refreshEditor() {
  if (!openEditor) return;
  const { name, h, s, l } = openEditor;
  const editor = $(`editor-${name}`);
  editor.querySelector(".hue").value = h;
  editor.querySelector(".saturation").value = s;
  editor.querySelector(".lightness").value = l;
  editor.querySelector(".saturation").style.background =
    `linear-gradient(to right, ${hslToHex(h, 0, l)}, ${hslToHex(h, 100, l)})`;
  editor.querySelector(".lightness").style.background =
    `linear-gradient(to right, #000000, ${hslToHex(h, s, 50)}, #ffffff)`;
  const hexInput = editor.querySelector(".hex");
  // don't rewrite the field while the user is typing in it
  if (document.activeElement !== hexInput) hexInput.value = resolved()[name];
}

function closeEditor() {
  if (openEditor) $(`editor-${openEditor.name}`).hidden = true;
  openEditor = null;
}

function toggleEditor(name) {
  const wasOpen = openEditor?.name === name;
  closeEditor();
  if (wasOpen) return;
  openEditor = { name, ...hexToHsl(resolved()[name]) };
  $(`editor-${name}`).hidden = false;
  refreshEditor();
}

// ---------- Building the list ----------

function slider(className, max, label) {
  const input = document.createElement("input");
  input.type = "range";
  input.className = `slider ${className}`;
  input.min = "0";
  input.max = String(max);
  input.step = "1";
  input.setAttribute("aria-label", label);
  return input;
}

function buildEditor(color) {
  const editor = document.createElement("div");
  editor.className = "editor";
  editor.id = `editor-${color.name}`;
  editor.hidden = true;

  const hue = slider("hue", 360, "Teinte");
  const saturation = slider("saturation", 100, "Saturation");
  const lightness = slider("lightness", 100, "Luminosité");

  const onSlide = () => {
    openEditor.h = Number(hue.value);
    openEditor.s = Number(saturation.value);
    openEditor.l = Number(lightness.value);
    setColor(color.name, hslToHex(openEditor.h, openEditor.s, openEditor.l));
  };
  hue.addEventListener("input", onSlide);
  saturation.addEventListener("input", onSlide);
  lightness.addEventListener("input", onSlide);

  const hex = document.createElement("input");
  hex.type = "text";
  hex.className = "hex";
  hex.maxLength = 7;
  hex.spellcheck = false;
  hex.setAttribute("aria-label", "Code hexadécimal");
  hex.addEventListener("input", () => {
    const match = hex.value.trim().match(HEX);
    if (!match) return;
    const value = `#${match[1]}`;
    Object.assign(openEditor, hexToHsl(value));
    setColor(color.name, value);
  });
  hex.addEventListener("blur", refreshEditor);

  editor.append(hue, saturation, lightness, hex);
  return editor;
}

function searchText(...parts) {
  return parts
    .join(" ")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function marker(className, id, text) {
  const element = document.createElement("span");
  element.className = className;
  element.id = id;
  element.textContent = text;
  element.hidden = true;
  return element;
}

// Hovering a row makes its color blink on the page
function highlightOnPage(name) {
  const now = Date.now();
  if (name === lastHighlight.name && now - lastHighlight.at < HIGHLIGHT_COOLDOWN_MS) return;
  lastHighlight = { name, at: now };
  browser.tabs
    .query({ active: true, currentWindow: true })
    .then(([tab]) => tab && browser.tabs.sendMessage(tab.id, { type: "highlight", name }))
    .catch(() => {});
}

function buildRow(color, group) {
  const row = document.createElement("div");
  row.className = "row";
  row.dataset.search = searchText(color.label, group.title, color.name);

  const pick = document.createElement("button");
  pick.type = "button";
  pick.className = "pick";
  pick.addEventListener("click", () => toggleEditor(color.name));
  const label = document.createElement("span");
  label.className = "label";
  label.textContent = color.label;
  const chip = document.createElement("span");
  chip.className = "chip";
  chip.id = `chip-${color.name}`;
  pick.append(
    label,
    marker("link", `link-${color.name}`, "🔗"),
    marker("warning", `warning-${color.name}`, "⚠"),
    chip,
  );

  const startHover = () => {
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => highlightOnPage(color.name), HOVER_DELAY_MS);
  };
  row.addEventListener("mouseenter", startHover);
  row.addEventListener("mouseleave", () => clearTimeout(hoverTimer));
  pick.addEventListener("focus", startHover);

  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "reset";
  reset.id = `reset-${color.name}`;
  reset.textContent = "↺";
  reset.title = "Revenir à la couleur d'origine";
  reset.setAttribute("aria-label", `Revenir à la couleur d'origine : ${color.label}`);
  reset.addEventListener("click", () => resetColor(color.name));

  row.append(pick, reset);
  return row;
}

function settingRow(key, label, search, control) {
  const row = document.createElement("div");
  row.className = "row setting";
  row.dataset.search = searchText(label, "mise en page texte", search);

  const head = document.createElement("div");
  head.className = "setting-head";
  const name = document.createElement("label");
  name.className = "label";
  name.textContent = label;
  name.htmlFor = control.id;
  const value = document.createElement("span");
  value.className = "setting-value";
  value.id = `value-${key}`;
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "reset";
  reset.id = `reset-${key}`;
  reset.textContent = "↺";
  reset.title = "Revenir au réglage d'origine";
  reset.setAttribute("aria-label", `Revenir au réglage d'origine : ${label}`);
  reset.addEventListener("click", () => setAppearance(key, DEFAULT_APPEARANCE[key]));
  head.append(name, value, reset);

  row.append(head, control);
  return row;
}

function scaleInput(key, { min, max, step }) {
  const input = document.createElement("input");
  input.type = "range";
  input.className = "scale";
  input.id = `range-${key}`;
  Object.assign(input, { min, max, step });
  input.addEventListener("input", () => setAppearance(key, Number(input.value)));
  return input;
}

function buildAppearance() {
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "Mise en page et texte";
  const count = document.createElement("span");
  count.className = "modified-count";
  count.id = "count-appearance";
  summary.appendChild(count);

  const font = document.createElement("select");
  font.id = "select-font";
  font.className = "font-select";
  font.append(...Object.entries(FONTS).map(([key, { label }]) => new Option(label, key)));
  font.addEventListener("change", () => setAppearance("font", font.value));

  details.append(
    summary,
    settingRow("spacing", "Espacement", "compact aere densite marges", scaleInput("spacing", SPACING)),
    settingRow("textSize", "Taille du texte", "grand petit zoom lisibilite", scaleInput("textSize", TEXT_SIZE)),
    settingRow("font", "Police", "font dyslexie lisibilite inter", font),
  );
  $("groups").appendChild(details);
}

function buildPresets() {
  const blank = { name: "Thème vierge", description: "Les couleurs du site", light: {} };
  $("presets").replaceChildren(
    ...[blank, ...PRESETS].map((preset) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "preset";
      button.title = preset.description;
      const colors = resolveColors(cleanColors(preset.light), "light");
      const swatches = document.createElement("span");
      swatches.className = "swatches";
      for (const name of ["background", "primary", "accent", "foreground"]) {
        const swatch = document.createElement("span");
        swatch.style.background = colors[name];
        swatches.appendChild(swatch);
      }
      const label = document.createElement("span");
      label.textContent = preset.name;
      button.append(swatches, label);
      button.addEventListener("click", () => {
        toggleNewTheme(false);
        addTheme(normalizeTheme({ ...preset, name: uniqueThemeName(preset.name), dark: {} }));
      });
      return button;
    }),
  );
}

function toggleNewTheme(open = $("new-theme").hidden) {
  $("new-theme").hidden = !open;
  $("theme-new").setAttribute("aria-expanded", String(open));
}

function buildGroups() {
  const container = $("groups");
  COLOR_GROUPS.forEach((group, index) => {
    const details = document.createElement("details");
    details.open = index === 0;

    const summary = document.createElement("summary");
    summary.textContent = group.title;
    const count = document.createElement("span");
    count.className = "modified-count";
    count.id = `count-${index}`;
    summary.appendChild(count);
    details.appendChild(summary);

    for (const color of group.colors) details.append(buildRow(color, group), buildEditor(color));
    container.appendChild(details);
  });
}

// ---------- Search ----------

function applySearch() {
  const query = searchText($("search").value.trim());
  const groups = document.querySelectorAll("#groups details");
  if (query && !searching) {
    for (const details of groups) details.dataset.wasOpen = String(details.open);
    searching = true;
  }
  if (openEditor) closeEditor();
  for (const details of groups) {
    const rows = [...details.querySelectorAll(".row")];
    for (const row of rows) row.hidden = Boolean(query) && !row.dataset.search.includes(query);
    const matches = rows.some((row) => !row.hidden);
    details.hidden = !matches;
    if (query) details.open = matches;
  }
  if (!query && searching) {
    for (const details of groups) details.open = details.dataset.wasOpen === "true";
    searching = false;
  }
}

// ---------- Themes ----------

function newThemeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function uniqueThemeName(name) {
  const base = name.trim().slice(0, THEME_NAME_MAX) || "Thème";
  const names = new Set(Object.values(state.themes).map((t) => t.name));
  if (!names.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base.slice(0, THEME_NAME_MAX - 4)} ${n}`;
    if (!names.has(candidate)) return candidate;
  }
}

function activateTheme(id) {
  state.activeThemeId = id;
  lastChange = { key: null, at: 0 };
  closeEditor();
  refresh();
  broadcast();
}

function addTheme(newTheme) {
  if (saveTimer) save();
  const id = newThemeId();
  state.themes[id] = newTheme;
  state.themeOrder.splice(state.themeOrder.indexOf(state.activeThemeId) + 1, 0, id);
  activateTheme(id);
  return save();
}

function startRename() {
  const input = $("theme-name");
  input.value = theme().name;
  input.hidden = false;
  $("theme-select").hidden = true;
  input.focus();
  input.select();
}

function endRename(keep) {
  const input = $("theme-name");
  if (input.hidden) return;
  input.hidden = true;
  $("theme-select").hidden = false;
  const name = input.value.trim().slice(0, THEME_NAME_MAX);
  if (keep && name && name !== theme().name) {
    theme().name = name;
    save();
  }
  refresh();
}

let deleteTimer = null;

function deleteTheme() {
  const button = $("theme-delete");
  if (!button.classList.contains("confirm")) {
    button.classList.add("confirm");
    button.textContent = "Confirmer ?";
    deleteTimer = setTimeout(cancelDelete, DELETE_CONFIRM_MS);
    return;
  }
  cancelDelete();
  clearTimeout(saveTimer);
  saveTimer = null;
  const id = state.activeThemeId;
  const index = state.themeOrder.indexOf(id);
  state.themeOrder.splice(index, 1);
  delete state.themes[id];
  undoStack = undoStack.filter((entry) => entry.themeId !== id);
  saveUndo();
  removeTheme(id);
  activateTheme(state.themeOrder[Math.max(0, index - 1)]);
  saveSettings(state);
}

function cancelDelete() {
  clearTimeout(deleteTimer);
  const button = $("theme-delete");
  button.classList.remove("confirm");
  button.textContent = "🗑";
}

// ---------- Export and import ----------

function openTransfer(kind, text) {
  const panel = $("transfer");
  panel.hidden = false;
  panel.dataset.kind = kind;
  $("transfer-error").hidden = true;
  $("import-confirm").hidden = kind !== "import";
  $("transfer-text").textContent =
    kind === "import"
      ? "Collez ici le texte d'un thème exporté :"
      : "La copie automatique n'a pas marché : copiez ce texte vous-même.";
  const data = $("transfer-data");
  data.value = text;
  data.readOnly = kind !== "import";
  data.focus();
  data.select();
}

function closeTransfer() {
  $("transfer").hidden = true;
}

function flashLabel(button, text) {
  const original = button.textContent;
  button.textContent = text;
  setTimeout(() => (button.textContent = original), 1500);
}

function exportTheme() {
  const { name, light, dark, appearance } = theme();
  const text = JSON.stringify(
    { format: EXPORT_FORMAT, version: 1, name, light, dark, appearance },
    null,
    2,
  );
  navigator.clipboard
    .writeText(text)
    .then(() => {
      closeTransfer();
      flashLabel($("export"), "Copié !");
    })
    .catch(() => openTransfer("export", text));
}

function importTheme() {
  const error = $("transfer-error");
  let data;
  try {
    data = JSON.parse($("transfer-data").value);
  } catch {
    data = null;
  }
  if (data?.format !== EXPORT_FORMAT) {
    error.textContent = "Ce texte n'est pas un thème exporté depuis cette extension.";
    error.hidden = false;
    return;
  }
  const imported = normalizeTheme(data);
  imported.name = uniqueThemeName(imported.name === "Thème" ? "Thème importé" : imported.name);
  const total = ["light", "dark"].reduce(
    (sum, key) => sum + Object.keys(data[key] ?? {}).length,
    0,
  );
  const kept = Object.keys(imported.light).length + Object.keys(imported.dark).length;
  const skipped = total - kept;
  const plural = skipped > 1 ? "s" : "";
  closeTransfer();
  addTheme(imported).then(() => {
    if (skipped > 0) showStatus(`${skipped} couleur${plural} inconnue${plural} ignorée${plural}.`);
  });
}

// ---------- Events ----------

function listen() {
  $("enabled").addEventListener("change", (event) => {
    state.enabled = event.target.checked;
    refresh();
    broadcast();
    saveSettings(state);
  });

  for (const button of document.querySelectorAll(".mode"))
    button.addEventListener("click", () => {
      mode = button.dataset.mode;
      lastChange = { key: null, at: 0 };
      closeEditor();
      refresh();
    });

  $("theme-select").addEventListener("change", (event) => {
    if (saveTimer) save();
    activateTheme(event.target.value);
    saveSettings(state);
  });
  $("theme-rename").addEventListener("click", startRename);
  $("theme-name").addEventListener("keydown", (event) => {
    if (event.key === "Enter") endRename(true);
    if (event.key === "Escape") {
      event.preventDefault();
      endRename(false);
    }
  });
  $("theme-name").addEventListener("blur", () => endRename(true));
  $("theme-duplicate").addEventListener("click", () => {
    const copy = structuredClone(theme());
    addTheme({ ...copy, name: uniqueThemeName(`${copy.name} (copie)`) });
  });
  $("theme-delete").addEventListener("click", deleteTheme);
  $("theme-new").addEventListener("click", () => toggleNewTheme());

  $("search").addEventListener("input", applySearch);

  $("undo").addEventListener("click", undo);
  document.addEventListener("keydown", (event) => {
    const isUndo = (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z";
    const inTextField = ["search", "transfer-data", "theme-name"].includes(document.activeElement?.id);
    if (!isUndo || inTextField || !state?.enabled) return;
    event.preventDefault();
    undo();
  });

  $("export").addEventListener("click", exportTheme);
  $("import").addEventListener("click", () =>
    $("transfer").hidden || $("transfer").dataset.kind !== "import"
      ? openTransfer("import", "")
      : closeTransfer(),
  );
  $("import-confirm").addEventListener("click", importTheme);

  $("reset-all").addEventListener("click", () => {
    pushUndo();
    lastChange = { key: null, at: 0 };
    theme()[mode] = {};
    syncEditor();
    changed();
  });

  $("unknown-dismiss").addEventListener("click", () => {
    ignoredColors = [...new Set([...ignoredColors, ...unknownColors])];
    browser.storage.local.set({ [IGNORED_KEY]: ignoredColors });
    refreshUnknown();
  });

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes[UNKNOWN_KEY]) return;
    unknownColors = changes[UNKNOWN_KEY].newValue ?? [];
    refreshUnknown();
  });

  // A save still waiting when the popup closes
  window.addEventListener("pagehide", () => {
    if (saveTimer) save();
  });
}

// The mode the active tab shows, so the popup opens on the colors you're looking at
async function pageMode() {
  try {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    return (await browser.tabs.sendMessage(tab.id, { type: "get-mode" })) ?? null;
  } catch {
    return null;
  }
}

async function showShortcut() {
  const command = (await browser.commands.getAll()).find((c) => c.name === "toggle-colors");
  if (command?.shortcut)
    $("switch").title = `Activer ou désactiver les couleurs personnalisées (${command.shortcut})`;
}

buildAppearance();
buildGroups();
buildPresets();
Promise.all([
  loadState(),
  browser.storage.local.get([UNDO_KEY, UNKNOWN_KEY, IGNORED_KEY]),
  pageMode(),
]).then(([loaded, local, currentMode]) => {
  state = loaded;
  mode = currentMode ?? "light";
  undoStack = (local[UNDO_KEY] ?? []).filter((entry) => entry.themeId in state.themes);
  unknownColors = local[UNKNOWN_KEY] ?? [];
  ignoredColors = local[IGNORED_KEY] ?? [];
  listen();
  refresh();
});
showShortcut();
