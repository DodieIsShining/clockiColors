// Every color the popup lets you change, grouped as they appear on the site.
// `name` is the site's CSS variable (without "--"), `value` its default color in light mode
// and `dark` in dark mode (same as `value` when absent).
// A "palette-<family>" name recolors every shade of a Tailwind color family (see palettes.js),
// and its `value` is the family's shade 500.
// `follows`: the color takes the other one's value until it is changed itself,
// in the modes where both have the same default.
// `contrastWith`: the background this text color is read on, for the contrast warning.
const COLOR_GROUPS = [
  {
    title: "Couleur principale",
    colors: [
      { name: "primary", label: "Boutons et liens", value: "#2b7fff", dark: "#155dfc" },
      { name: "primary-foreground", label: "Texte sur les boutons", value: "#eff6ff", dark: "#1c398e", contrastWith: "primary" },
      { name: "ring", label: "Contour de sélection", value: "#2b7fff", dark: "#1447e6", follows: "primary" },
    ],
  },
  {
    title: "Page",
    colors: [
      { name: "background", label: "Fond", value: "#ffffff", dark: "#09090b" },
      { name: "foreground", label: "Texte", value: "#09090b", dark: "#fafafa", contrastWith: "background" },
      { name: "card", label: "Cartes", value: "#ffffff", dark: "#18181b" },
      { name: "card-foreground", label: "Texte des cartes", value: "#09090b", dark: "#fafafa", follows: "foreground", contrastWith: "card" },
      { name: "popover", label: "Menus déroulants", value: "#ffffff", dark: "#18181b", follows: "card" },
      { name: "popover-foreground", label: "Texte des menus", value: "#09090b", dark: "#fafafa", follows: "card-foreground", contrastWith: "popover" },
      { name: "border", label: "Bordures", value: "#e4e4e7", dark: "#222224" },
      { name: "input", label: "Bordures des champs", value: "#e4e4e7", dark: "#2e2e30", follows: "border" },
    ],
  },
  {
    title: "Barre latérale",
    colors: [
      { name: "sidebar", label: "Fond", value: "#fafafa", dark: "#18181b" },
      { name: "sidebar-foreground", label: "Texte", value: "#09090b", dark: "#fafafa", follows: "foreground", contrastWith: "sidebar" },
      { name: "sidebar-accent", label: "Élément survolé", value: "#f4f4f5", dark: "#27272a", follows: "accent" },
      { name: "sidebar-accent-foreground", label: "Texte survolé", value: "#18181b", dark: "#fafafa", follows: "accent-foreground", contrastWith: "sidebar-accent" },
      { name: "sidebar-primary", label: "Élément actif", value: "#2b7fff", dark: "#155dfc", follows: "primary" },
      { name: "sidebar-primary-foreground", label: "Texte actif", value: "#eff6ff", dark: "#1c398e", follows: "primary-foreground", contrastWith: "sidebar-primary" },
      { name: "sidebar-border", label: "Bordures", value: "#e4e4e7", dark: "#222224", follows: "border" },
      { name: "sidebar-ring", label: "Contour de sélection", value: "#2b7fff", dark: "#1447e6", follows: "ring" },
    ],
  },
  {
    title: "Éléments secondaires",
    colors: [
      { name: "secondary", label: "Boutons secondaires", value: "#f4f4f5", dark: "#27272a" },
      { name: "secondary-foreground", label: "Texte des boutons secondaires", value: "#18181b", dark: "#fafafa", contrastWith: "secondary" },
      { name: "muted", label: "Zones grisées", value: "#f4f4f5", dark: "#27272a" },
      { name: "muted-foreground", label: "Texte discret", value: "#71717b", dark: "#9f9fa9", contrastWith: "background" },
      { name: "accent", label: "Survol des menus", value: "#f4f4f5", dark: "#27272a" },
      { name: "accent-foreground", label: "Texte survolé", value: "#18181b", dark: "#fafafa", contrastWith: "accent" },
    ],
  },
  {
    title: "États",
    colors: [
      { name: "destructive", label: "Suppression et erreurs", value: "#e7000b", dark: "#ff6467" },
      { name: "custom-green", label: "Chronomètre en cours", value: "#ccffd4" },
    ],
  },
  {
    title: "Sites",
    colors: [
      { name: "palette-sky", label: "Paris, logs, badge Prépa", value: "#00a6f4" },
      { name: "palette-cyan", label: "Villejuif", value: "#00b8db" },
      { name: "palette-fuchsia", label: "Toulouse", value: "#e12afb" },
      { name: "palette-emerald", label: "Rennes, budget Prépa", value: "#00bc7d" },
      { name: "palette-lime", label: "Lyon", value: "#7ccf00" },
      { name: "palette-indigo", label: "Strasbourg, échange proposé", value: "#615fff" },
      { name: "palette-violet", label: "Remote, badge Divers", value: "#8e51ff" },
    ],
  },
  {
    title: "Types de créneaux",
    colors: [
      { name: "palette-green", label: "Permanence, shift accepté", value: "#00c950" },
      { name: "palette-blue", label: "TD, shift en attente, budget Total", value: "#2b7fff" },
      { name: "palette-orange", label: "Conférence", value: "#ff6900" },
      { name: "palette-yellow", label: "Autre", value: "#f0b100" },
      { name: "palette-purple", label: "QA", value: "#ad46ff" },
      { name: "palette-pink", label: "Colle, budget Divers", value: "#f6339a" },
      { name: "palette-teal", label: "Follow-up", value: "#00bba7" },
    ],
  },
  {
    title: "Alertes et budgets",
    colors: [
      { name: "palette-red", label: "Erreurs, refus, budget FAF", value: "#fb2c36" },
      { name: "palette-amber", label: "Avertissements, budget Astreinte, badge FAF", value: "#fe9a00" },
      { name: "palette-rose", label: "Badge Astreinte", value: "#ff2056" },
      { name: "palette-slate", label: "Budget sans type", value: "#62748e" },
      { name: "palette-zinc", label: "Barre de budget vide", value: "#71717b" },
      { name: "palette-gray", label: "Gris (titres, menus, rôles)", value: "#6a7282" },
    ],
  },
  {
    title: "Graphiques",
    colors: [
      { name: "chart-1", label: "Série 1", value: "#f54900", dark: "#1447e6" },
      { name: "chart-2", label: "Série 2", value: "#009689", dark: "#00bc7d" },
      { name: "chart-3", label: "Série 3", value: "#104e64", dark: "#fe9a00" },
      { name: "chart-4", label: "Série 4", value: "#ffb900", dark: "#ad46ff" },
      { name: "chart-5", label: "Série 5", value: "#fe9a00", dark: "#ff2056" },
    ],
  },
];

const MODES = ["light", "dark"];
const ALL_COLORS = COLOR_GROUPS.flatMap((group) => group.colors);
const COLOR_BY_NAME = Object.fromEntries(ALL_COLORS.map((color) => [color.name, color]));
const VALID_COLOR = /^#[0-9a-f]{6}$/;

function defaultColor(name, mode) {
  const color = COLOR_BY_NAME[name];
  return mode === "dark" ? (color.dark ?? color.value) : color.value;
}

function linkSource(name, mode) {
  const { follows } = COLOR_BY_NAME[name];
  return follows && defaultColor(follows, mode) === defaultColor(name, mode) ? follows : null;
}

// The color shown for every name in one mode: the user's own, else the linked one, else the default
function resolveColors(overrides, mode) {
  const resolved = {};
  const resolve = (name) => {
    if (!(name in resolved)) {
      const source = linkSource(name, mode);
      resolved[name] = overrides[name] ?? (source ? resolve(source) : defaultColor(name, mode));
    }
    return resolved[name];
  };
  ALL_COLORS.forEach((color) => resolve(color.name));
  return resolved;
}

// What the color would be without the user's own choice for it
function inheritedColor(name, mode, resolved) {
  const source = linkSource(name, mode);
  return source ? resolved[source] : defaultColor(name, mode);
}

function changedColors(overrides, mode) {
  return Object.entries(resolveColors(overrides, mode)).filter(
    ([name, value]) => value !== defaultColor(name, mode),
  );
}

function cleanColors(colors) {
  if (!colors || typeof colors !== "object") return {};
  return Object.fromEntries(
    Object.entries(colors)
      .filter(([name, value]) => name in COLOR_BY_NAME && typeof value === "string")
      .map(([name, value]) => [name, value.toLowerCase()])
      .filter(([, value]) => VALID_COLOR.test(value)),
  );
}
