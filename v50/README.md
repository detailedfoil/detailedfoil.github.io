# Volvo V50 2.4i SE · 2004 UK estate

[Open the model](https://detailedfoil.github.io/v50/) · [Switch assistants](https://detailedfoil.github.io/v50/handover.html) · [Current handover](HANDOVER.md) · [Research](research/README.md)

The shared project lives in the **v50/** folder on the **main** branch of **detailedfoil/detailedfoil.github.io**. This is a static Three.js workshop. Every other folder in this repository is outside the project.

## Continuing work

1. Read [HANDOVER.md](HANDOVER.md), then check recent commits touching this directory and any open pull requests. Pick up the newest work, including an unfinished branch when it exists.
2. Make focused changes within this folder. Run the model with a static HTTP server, for example `python3 -m http.server 8000` at the repository root and visit `http://localhost:8000/v50/`. Dependencies are included. The model runs locally, with a pre-rendered gallery for devices without WebGL 2.
3. Update HANDOVER.md with changes, checks, unresolved issues and one specific next task. Commit and push working checkpoints early. Keep unverified claims separate from measured facts. Report the branch or pull request when handing off.
4. A merge to main updates the Pages version. A branch that has only been pushed is recoverable but is not yet live. Never force-push to recover work.

## Code map

- `js/start.js` selects the live model or the fallback gallery. `js/app.js` controls scene assembly, cameras, animation and visibility. Add `?test` to open the model directly in inspection mode. Check `window.APP.ready`, `window.APP.buildErrors` and `window.APP.PARTS`.
- `js/body.js` owns the body surface, light units, glass, mirrors, door cards and closures. Curves cut the same mathematical surface so reflections follow adjacent panels.
- `js/chassis.js` contains wheels, brakes, suspension and underbody. `js/engine.js`, `js/trans.js`, `js/ratios.js` and `js/bay.js` hold the mechanical assemblies. `js/interior.js` contains the cabin.
- `js/core.js` contains shared materials, units, part registration, mesh baking and procedural textures. `js/studio.js` and `js/garage.js` provide lighting and environment. `js/ui.js` controls the workshop UI.
- `js/flow.js` holds the see-through flow view and the night light effects. `js/fit.js` tucks hidden parts inside the finished body before baking.
- `js/gallery.js` and `views/` support fallback devices. The WebP images are renders of this project. Check gallery consistency after changing geometry.
- `vendor/` contains Three.js r160 and its licence. Keep the import map relative for subdirectory hosting.

The coordinate system uses metres. X points forward, Y up, Z towards the right-hand driver's seat. Ground origin is halfway between the axles. Preserve the part registry, pivots, independent visibility and exploded assembly controls. Never add identifying vehicle details, raw user images, secrets or unrelated project files to this public folder.

## Repeatable checks

Load `/v50/?test` on a WebGL 2 device. When the car appears, run the following in the browser console. This resets the scene to the front three-quarter view when complete.

```js
await (await import('./js/checks.js')).checkV50()
```

The test reads the closed model’s transformed mesh vertices, excludes attached handles, mirrors and roof rails from the body figures and measures tracks from wheel pivots. It checks all seven opening panels, the driver’s mirror, steering, right indicators and hazard lights. The engine checks in `js/engine-checks.js` also measure crank flange clearance, tappet and valve dimensions, actual peak lifts, spring travel, cam contact and piston clearance over 720° at both simulated timing limits. A pass establishes the model’s dimensions and movement. Local curves still need comparison with reference views.

For a handover after an interrupted session, look at [remote branches](https://github.com/detailedfoil/detailedfoil.github.io/branches) even if no pull request was opened. Check which changes actually touch this directory and compare them with main. If a newer working branch exists, carry those changes forward. Report its name before moving on.

## Interior

Open **View → Interior** to inspect the cabin, driver’s position, floating centre console, front seat or rear bench. [Interior references](research/Interior.md) lists the evidence for the RHD controls and SE trim. The added switch legends and panel readouts illustrate the layout. The gear lever, steering wheel, pedals, ignition key and instrument needles respond to workshop controls.

## Render the fallback gallery

Use Python 3 with Playwright and Chromium for this step. The website itself has no new dependencies. From the repository root, run `python3 -m http.server 8765 --bind 127.0.0.1`. In another terminal at the root run

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
python3 v50/scripts/render_gallery.py
```

Set `CHROMIUM` to an existing Chromium executable to skip the browser download. Use a browser with WebGL 2 and SwiftShader support. The script opens the local workshop in test mode, runs `checkV50()` and captures the model canvas without the interface. It writes 48 orbit frames in 7.5° steps and 16 detail views as 1280 × 820 WebPs, plus the part catalogue. Texture grain is seeded for the export. Browser and font differences can still affect pixels.

For a partial refresh, pass frame names, e.g. `python3 v50/scripts/render_gallery.py interior driver console seats bench`. Every run refreshes `views/parts.json`. Check the diff before committing. Keep the local server pointed at the checkout being rendered.
