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
- `js/gallery.js` and `views/` support fallback devices. The WebP images are renders of this project. Check gallery consistency after changing geometry.
- `vendor/` contains Three.js r160 and its licence. Keep the import map relative for subdirectory hosting.

The coordinate system uses metres. X points forward, Y up, Z towards the right-hand driver's seat. Ground origin is halfway between the axles. Preserve the part registry, pivots, independent visibility and exploded assembly controls. Never add identifying vehicle details, raw user images, secrets or unrelated project files to this public folder.
