// Spacing, text size and font of the site, saved per theme.
// Tailwind 4 derives every margin and padding from --spacing and every text size from --text-*,
// so changing those variables rescales the whole site.

const SPACING = { min: 0.75, max: 1.25, step: 0.05 };
const TEXT_SIZE = { min: 0.85, max: 1.3, step: 0.05 };
const DEFAULT_APPEARANCE = { spacing: 1, textSize: 1, font: "default" };

// Tailwind's default sizes, in rem
const TEXT_SIZES = {
  xs: 0.75,
  sm: 0.875,
  base: 1,
  lg: 1.125,
  xl: 1.25,
  "2xl": 1.5,
  "3xl": 1.875,
  "4xl": 2.25,
  "5xl": 3,
  "6xl": 3.75,
  "7xl": 4.5,
  "8xl": 6,
  "9xl": 8,
};

// `files`: fonts bundled in fonts/, by weight. `fallback`: used while they load, or if they can't
const FONTS = {
  default: { label: "Celle du site" },
  system: { label: "Système", stack: "system-ui, sans-serif" },
  inter: {
    label: "Inter",
    files: { 400: "inter-400.woff2", 500: "inter-500.woff2", 600: "inter-600.woff2", 700: "inter-700.woff2" },
  },
  atkinson: {
    label: "Atkinson Hyperlegible (lisibilité)",
    files: { 400: "atkinson-hyperlegible-400.woff2", 700: "atkinson-hyperlegible-700.woff2" },
  },
  opendyslexic: {
    label: "OpenDyslexic (dyslexie)",
    files: { 400: "opendyslexic-400.woff2", 700: "opendyslexic-700.woff2" },
  },
  firacode: {
    label: "FiraCode Nerd Font",
    fallback: "ui-monospace, monospace",
    files: {
      400: "firacode-nerd-400.woff2",
      500: "firacode-nerd-500.woff2",
      600: "firacode-nerd-600.woff2",
      700: "firacode-nerd-700.woff2",
    },
  },
  serif: { label: "Serif", stack: 'ui-serif, Georgia, "Times New Roman", serif' },
  mono: { label: "Monospace", stack: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace' },
};

function clampToStep(value, { min, max, step }) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  const clamped = Math.min(max, Math.max(min, number));
  return Math.round(clamped / step) * step;
}

function normalizeAppearance(appearance) {
  return {
    spacing: Number(clampToStep(appearance?.spacing ?? 1, SPACING).toFixed(2)),
    textSize: Number(clampToStep(appearance?.textSize ?? 1, TEXT_SIZE).toFixed(2)),
    font: appearance?.font in FONTS ? appearance.font : "default",
  };
}

function isDefaultAppearance(appearance) {
  return Object.entries(DEFAULT_APPEARANCE).every(([key, value]) => appearance[key] === value);
}

function fontFamilyName(key) {
  return `ClockiShift ${FONTS[key].label.split(" (")[0]}`;
}

// `fontUrl` turns a file of fonts/ into a URL the page can load
function appearanceCss(appearance, fontUrl) {
  const variables = [];
  const rules = [];

  if (appearance.spacing !== 1) variables.push(`--spacing: calc(0.25rem * ${appearance.spacing})`);

  if (appearance.textSize !== 1) {
    for (const [size, rem] of Object.entries(TEXT_SIZES))
      variables.push(`--text-${size}: ${(rem * appearance.textSize).toFixed(4)}rem`);
    rules.push(`body { font-size: ${appearance.textSize}rem !important; }`);
  }

  const font = FONTS[appearance.font];
  if (font.files) {
    const family = fontFamilyName(appearance.font);
    for (const [weight, file] of Object.entries(font.files))
      rules.push(
        `@font-face { font-family: "${family}"; src: url("${fontUrl(file)}") format("woff2"); font-weight: ${weight}; font-display: swap; }`,
      );
    variables.push(`--font-sans: "${family}", ${font.fallback ?? "system-ui, sans-serif"}`);
  } else if (font.stack) {
    variables.push(`--font-sans: ${font.stack}`);
  }
  if (font.files || font.stack) variables.push("--default-font-family: var(--font-sans)");

  if (variables.length === 0 && rules.length === 0) return "";
  const declarations = variables.map((line) => `  ${line} !important;`).join("\n");
  return [variables.length ? `:root {\n${declarations}\n}` : "", ...rules].filter(Boolean).join("\n");
}
