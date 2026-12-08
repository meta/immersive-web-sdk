---
outline: [2, 4]
---

# Chapter 8: Build & Deploy

You've built an amazing WebXR experience! Now it's time to optimize and deploy it so others can experience your creation. This chapter shows you how to build for production and deploy to GitHub Pages.

## Production Build Process

Your starter app uses Vite to create a production build. When you run `npm run build`, it:

- Bundles and minifies your JavaScript/TypeScript code
- Generates a deployable static site in the `dist/` folder

## Building Your Project

Navigate to your project directory and run:

```bash
npm run build
```

This creates a `dist/` folder with your application. The build automatically:

- Bundles and minifies JavaScript
- Copies public assets
- Splits each optional feature (UI, locomotion, grabbing, physics, audio and
  so on) into its own chunk, which downloads only when the feature is on
- Excludes Havok when `world.features.physics` is `false`
- Retains only bundled fonts referenced by static UIKitML under `public/`
- Leaves out development tooling, such as the agent (MCP) runtime

To keep the build running with no connection after one online visit, see [Run Your Web Experience Offline](/guides/08b-offline).

### Inspecting the Production Bundle

Vite prints each emitted file and its compressed size. For a repeatable local
inventory, build and sort the asset files by size:

```bash
npm run build
find dist/assets -maxdepth 1 -type f -exec du -h {} + | sort -h
```

Set `world.features.physics` in `iwsdk.config.json` to match the application;
`false` removes the Havok JavaScript and WASM payload. IWSDK also scans static
UIKitML and removes unreferenced packaged font modules. Custom `@font-face`
TTFs remain ordinary public assets and are not treated as bundled families.

If the application loads UIKitML from a remote endpoint or constructs the
bundled family name dynamically, retain those families explicitly in
`vite.config.ts` because build-time scanning cannot see that content:

```typescript
iwsdkDev({
  bundle: { fonts: ['roboto', 'inter'] },
});
```

Use `fonts: 'all'` only when font selection is fully dynamic. A production
attempt to load an excluded family fails with a message naming this escape
hatch instead of silently downloading every packaged atlas.

Lucide icons follow the same rule. The default UIKitML kit can name any of
about 1,600 Lucide icon components, but a production build keeps only the icons
used in static UIKitML, plus the few that Horizon components use internally.
List the icons that only remote or generated UIKitML uses:

```typescript
iwsdkDev({
  bundle: { icons: ['Settings', 'CircleHelp'] },
});
```

Use `icons: 'all'` only when icon selection is fully dynamic; it adds several
megabytes to the bundle. If UIKitML in a production build names an icon that
was left out, parsing fails with an error that points to this option.

### Removing Features You Don't Use

A feature that is off never downloads, but its chunk is still built. To remove
a feature from the build entirely, list it in `bundle.exclude`. This also turns
off features that are on by default (`spatialUI` and `audio`):

```typescript
iwsdkDev({
  bundle: { exclude: ['spatialUI', 'audio', 'locomotion', 'grabbing'] },
});
```

The features are `audio`, `camera`, `environmentRaycast`, `gaze`, `grabbing`,
`layers`, `locomotion`, `physics`, `sceneUnderstanding` and `spatialUI`. An app
that only needs Three.js, the ECS and the development tools can exclude all of
them.

Excluding a feature is checked, not guessed. The build fails, naming the file
to change, when:

- `iwsdk.config.json` turns the feature on,
- a scene uses one of the feature's components (for example `PanelUI` or
  `OneHandGrabbable`), or
- app code still imports the feature (for example `PanelUISystem`), so its code
  would be bundled anyway.

The same exclusions apply in `npm run dev`, so the dev server behaves like the
production build.

### Finding What You Can Drop

`npx @iwsdk/cli bundle report` builds the app into a temporary directory and
prints, for each feature: whether it downloads at startup, the gzipped size of
its chunk, what uses it (a setting in `iwsdk.config.json`, a scene component,
an import in app code, `.uikitml` files) and whether `bundle.exclude` can drop
it. The report ends with the `bundle.exclude` setting to use. Features that are
off cost only build output, not download time; default-on `spatialUI` and
`audio` download at startup, so a production build also warns when either is
unused.

The report cannot see UI or components that only arrive at runtime, for
example UIKitML fetched from a remote URL. Keep those features.

### Building for Older or Restricted Browsers

Some targets run an older browser engine, for example an embedded Chromium 61
that has ES modules but no dynamic `import()`, and sometimes no Web Workers or
WebAssembly. Build for them with `bundle.legacy` instead of writing shims:

```typescript
iwsdkDev({
  bundle: {
    legacy: true, // { target: 'chrome61', workers: false, wasm: false }
    exclude: ['spatialUI', 'audio', 'locomotion', 'grabbing'],
  },
});
```

A legacy build:

- lowers syntax to `target` and checks the output against it,
- loads the chunks through the SystemJS loader (`System.register` format)
  instead of ES modules, keeping each feature in its own chunk,
- runs a small polyfill prelude first (`globalThis`, `Object.fromEntries`,
  `Array.prototype.flat`/`at`, `Promise.prototype.finally`, `structuredClone`,
  `AbortController` and a few more),
- with `workers: false`, runs locomotion and physics on the main thread,
- with `wasm: false`, excludes physics (Havok) and spatial UI (UIKit lays out
  with yoga-layout, which is WebAssembly), and fails the build if
  `iwsdk.config.json` turns either on.

`npm run dev` still serves modern modules; check a legacy build on the target
device with `npm run build` and `npm run preview`. Custom TTF fonts in UIKitML
also need workers and WebAssembly; the bundled fonts do not.

## Asset Optimization

Vite copies files from `public/` without rewriting them. Optimize large models and
textures in your asset-production pipeline before adding them to the project, then
verify their visual quality and download size in a production build.

## Deploying to GitHub Pages

This section covers GitHub Pages. For additional hosting options, see [Host Your Web Experience](/guides/08a-web-hosting).

GitHub Pages provides free hosting perfect for WebXR applications.

### Step 1: Configure Base Path

Update your `vite.config.ts` to set the correct base path:

```typescript
export default defineConfig({
  base: '/your-repository-name/', // Must match your GitHub repo name
  // ... rest of your existing config
});
```

### Step 2: Manual Deployment

Install the gh-pages tool and deploy:

```bash
# Install deployment tool
npm install -D gh-pages

# Build and deploy
npm run build
npx gh-pages -d dist
```

### Step 3: Enable GitHub Pages

1. Go to your repository on GitHub
2. **Settings** → **Pages**
3. Source: "Deploy from a branch"
4. Select `gh-pages` branch
5. **Save**

Your app will be live at: `https://yourusername.github.io/your-repository-name/`

### Automated Deployment with GitHub Actions

For automatic deployment on every push, create `.github/workflows/deploy.yml`:

```yaml
name: Deploy to GitHub Pages

on:
  push:
    branches: ['main']

  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

jobs:
  build-and-deploy:
    runs-on: ubuntu-latest

    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'

      - name: Install dependencies
        run: npm install

      - name: Build
        run: npm run build

      - name: Upload artifact
        uses: actions/upload-pages-artifact@v3
        with:
          path: './dist'

      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
```

## What's Next?

Congratulations! You've completed the IWSDK getting-started tutorial and successfully built and deployed your first WebXR application. You've now experienced the complete end-to-end workflow of IWSDK development - from creating basic 3D scenes to implementing custom systems and deploying optimized applications.

Throughout this tutorial, you've learned how to:

- Set up IWSDK projects and load external assets
- Create professional environments with lighting and backgrounds
- Build interactive experiences with grabbing and locomotion
- Develop custom systems and components using ECS architecture
- Build and deploy IWSDK applications

You now have the foundation to create professional WebXR experiences with IWSDK!
