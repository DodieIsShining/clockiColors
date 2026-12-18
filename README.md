# ClockiShift Colors

Firefox extension that recolors ClockiShift.

## Files

| File | Role |
| --- | --- |
| `colors.js` | Every color the popup offers: site variable, label, light and dark defaults, links, contrast pairs |
| `palettes.js` | Tailwind's default shades, and how a family's 11 shades are rebuilt from one picked color |
| `storage.js` | Themes and settings in `storage.sync` |
| `content.js` | Applies the colors on ClockiShift, live preview, hover highlight, detection of new site colors |
| `background.js` | Keyboard shortcut and toolbar badge |
| `popup.*` | The popup |

## When the site's colors change

The toolbar badge shows how many colors the site uses that the extension doesn't handle,
and the popup lists their variable names.

1. Add each new variable to `colors.js` (light default in `value`, dark default in `dark`).
   A new Tailwind family (`--color-<family>-<shade>`) needs its shades in `palettes.js`
   and a `palette-<family>` entry in `colors.js`.
2. Raise `version` in `manifest.json`.
3. Release (below).

## Install

Download the `.xpi` of the [latest release](../../releases/latest) and open it in Firefox
(`about:addons` → ⚙️ → **Install Add-on From File…**). It then updates by itself.

## Release

1. Raise `version` in `manifest.json` and commit.
2. Tag that version and push the tag:

   ```bash
   git tag v1.4.1
   git push origin main v1.4.1
   ```

The **Release** workflow then:

- checks that the tag matches the manifest version,
- adds the `update_url` (`https://<owner>.github.io/<repo>/updates.json`) to the manifest,
- signs the extension with Mozilla (unlisted),
- publishes the signed `.xpi` as a GitHub release,
- publishes `updates.json` on GitHub Pages, pointing to that release.

Firefox checks `updates.json` about once a day; `about:addons` → ⚙️ → **Check for Updates** forces it.

A version Mozilla has signed can't be signed again: if the workflow fails after signing,
raise the version and tag again.

### Secrets

The Mozilla API keys are only in the repository secrets `AMO_API_KEY` and `AMO_API_SECRET`
(Settings → Secrets and variables → Actions). They are never in the code.
To sign locally instead, put them in environment variables, never in a file of this folder.

## Keyboard shortcut

`Alt+Shift+C` turns the custom colors on and off. It can be changed in
`about:addons` → ⚙️ → **Manage Extension Shortcuts**.
