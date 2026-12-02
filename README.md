# Stacked Life

A browser-based, multilayer Game of Life. Choose **any positive number of layers**, edit each layer's rules, and explore the stack in 3D or as individual grids. There is no fixed layer limit in the engine or UI; usable stack sizes depend on your device's memory and speed.

[Run Stacked Life](https://kumquatpye2.github.io/stacked-life/) · [GitHub repository](https://github.com/KumquatPye2/stacked-life)

This project replaces the ASP.NET hosting requirement of the original Life application with a static website. The original two-layer, three-layer, and three-layer feedback configurations are presets. The original published binaries and scripts remain on disk but are excluded from Git and the deployment.

## Run locally

Install Node.js 22 or newer, then run:

```sh
npm start
```

Open [the local preview](http://127.0.0.1:4173/stacked-life/). No npm packages, .NET runtime, API keys, or server backend are needed. `npm start` builds the files into `dist/` and serves the exact deployment output. After editing, restart it to rebuild. You can also open `wwwroot/index.html` directly.

```sh
npm test       # Simulation regression tests
npm run build  # Static deployment output in dist/
npm run check  # Syntax, tests, and deployment build
```

## Controls

- **Starting point:** the original presets, plus classic one-layer Conway.
- **Layers / Build stack:** enter any positive integer. Building a new stack resets the rules to that mode's defaults.
- **Feed back:** adds the top layer's neighborhood to the bottom layer. It does nothing with one layer.
- **Rules:** set the inclusive survival range and exact birth count for each layer. Apply rules and restart to commit edits.
- **Seed / Reseed:** choose R-pentomino, glider, blinker, or a fresh random field. Uses the currently applied rules.
- **Pause / Step / Speed:** control time; Step always pauses and advances exactly one generation.
- **Views:** drag to orbit, scroll to zoom, reset the camera, or inspect individual layers. Visibility switches affect only the display.
- **Keyboard:** Space toggles running, N steps, R reseeds. Shortcuts do not intercept typing or focused controls.

The simulation stops advancing in hidden tabs and starts paused when reduced motion is requested. WebGL failure falls back to Layer view.

## The generalized rules

All layers use the **previous generation**, so updates are simultaneous. The outermost row and column are always dead, with no wrapping.

For cell `(x, y)` in layer `k` (counted from zero at the bottom), let:

- `n[k]` = its eight same-layer neighbors.
- `c[k]` = whether that layer's center cell is alive (0 or 1).

The forward count is:

```text
count[k] = n[k] + sum(n[j] + c[j], for every j below k)
```

The engine computes this with a running sum rather than separate variables for each layer. Its cost is O(layers × grid width × grid height), with two reusable cell buffers per layer. It has no hard-coded layer cases.

With feedback and two or more layers, the bottom layer additionally counts `n[top] + c[top]`. This extra feedback is not added again to higher layers. A single layer never counts itself twice.

This deliberately preserves what the original JavaScript **actually computed**: the third layer inherited counts from **all** lower layers, even though the original UI described just layers two and three. The new UI and these docs describe the actual behavior. Tests compare the new engine with fixtures captured from all three original step functions.

Default forward rules are survival 2–3 / birth 3 on the bottom and survival 3–4 / birth 4 above it. Feedback defaults are survival 4–4 / birth 4 on every layer, matching the original feedback preset. For a one-layer stack, Conway defaults apply even when feedback is selected.

## GitHub repository and Pages

The intended repository name is `stacked-life`. The site works under any repository subpath because every local asset URL is relative.

1. Create a GitHub repository and push this project on `main`.
2. In **Settings → Pages → Build and deployment**, choose **GitHub Actions** as the source.
3. Push to `main`, or run **Check and deploy Pages** from the Actions tab.

The workflow checks syntax, runs the regression tests, builds `dist/`, and deploys that folder using GitHub's Pages actions. Pull requests run checks without deployment. Only static assets are uploaded; the original Windows binaries are excluded. See [GitHub's custom Pages workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

If setting up with GitHub CLI:

```sh
gh auth login
gh repo create stacked-life --public --source=. --remote=origin --push
gh api --method POST repos/{owner}/stacked-life/pages -f build_type=workflow
gh workflow run pages.yml
```

After the first successful deployment, the expected URL is `https://<owner>.github.io/stacked-life/`. If you choose another owner or repository name, update the View source link in `wwwroot/index.html`.

## Source layout

| File | Purpose |
| --- | --- |
| `wwwroot/js/engine.js` | Renderer-independent simulation; also usable with `require()` in Node |
| `wwwroot/js/app.js` | Controls, one animation loop, 3D instancing, and 2D fallback |
| `wwwroot/index.html`, `wwwroot/css/life.css` | Responsive, buildless interface |
| `tests/` | Original-behavior fixtures and generalized-engine checks |
| `scripts/build.cjs`, `scripts/serve.cjs` | Dependency-free static build and preview |
| `.github/workflows/pages.yml` | Automated validation and GitHub Pages deployment |

The existing vendored **Three.js r118** is retained for 3D rendering, with its MIT notice in `wwwroot/LICENSE-three.txt`. No external fonts, CDN requests, or analytics are used. Each layer uses one instanced mesh; rendering resources are reused across generations. The application source has no new license assigned; the author can choose a project license separately.
