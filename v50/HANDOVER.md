# Current V50 handover

## Checkpoint, 23 December 2026 (afternoon): the owner's trim, two more levels

- **Confirmed by the owner:** 17-inch Sculptor wheels, dark **cloth** seats, roof rails, rear parking sensors, **no** headlamp washers, **no** bar between the strut towers, **no** external fuel filter (some V50s have one in the line; his only has the one in the tank). The dash trim was not commented on. The weave is a reconstruction.
- **Cloth seats** in js/interior.js `seatTex`. Washer covers, second pump and jet valve removed.
- **Rear parking sensors** (`el_parksens`): four, as in the factory pictures, on one harness that unplugs below the right-hand tail lamp. **Control box** (`el_pam`) behind the right-hand boot trim. Positions `PARK`, `PARK_Y`, `PAM` and `parkAt(z)` in js/body.js are estimates; the manual gives none. The bumper beam is shorter to clear them.
- **Starter.** Two stud-headed bolts now go in from the gearbox side and carry a cable bracket (`eng_starterbracket`), as in the B5244S4 page. `STARTER` in js/engine.js holds the bolt positions for the starter, bellhousing and level.
- **Two levels, nine in all:** Parking sensors (`park`, 23 steps, no torques given by Volvo) and Starter motor (`starter`, 41 steps; bolts 50 Nm, lead 11 Nm, bracket 10 Nm). The bellows clamp, scoop and battery earth reuse the older levels' positions.
- **Inside-out parts fixed.** An audit by signed volume found 39 solids with their faces inwards (steering wheel rim, door armrests, pistons, starter, throttle, flywheel, air scoop, left horn and others). `lathe()` and the capped `sweep()` now turn closed solids the right way, and `bake()` corrects mirrored groups. What the audit still lists is meant: the bonnet liner and the five inlet ducts.
- **Checked.** 338 parts, dimensions unchanged, interface and wiring tests with no errors, eight of the nine levels played to the end with no mistakes (rear brakes not replayed). Not tried on a real phone.

## Checkpoint, 23 December 2026 (midday): exhaust, pipes and battery as on the 2.4i

All from the B5244S4 or all-engine pages of the manual; shapes and sizes are reconstructed.

- **Exhaust.** Manifold sweeps to the gearbox end into a collector with a four-bolt flange (`EXH` in js/engine.js, engine frame). js/bay.js takes it over the rack and subframe to the flexible joint, then the catalyst sloping into the tunnel mouth, two-bolt flange, front silencer. About 780 mm flange to flange, as a replacement part lists. Front oxygen sensor just below the manifold flange, rear one in the middle of the catalyst with its plug by the subframe.
- **Tunnel mouth opened.** The bulkhead now ends at the toe board and the subframe has no exhaust arch. The console no longer hangs through the floor.
- **Brake, fuel and vapour pipes** run along the car's right side of the tunnel, as in two of Volvo's under-floor views. `LINE_Z` in js/chassis.js.
- **Battery** stands lengthways beside the left strut tower and reaches under the scuttle, posts to the engine side, positive at the front. Full length (278 mm) but 168 mm wide instead of 175 to clear the modelled manifold. Fuse box 50 mm further inboard. The 41-way plug, harness, leads, servo vacuum hose and battery level moved with it.
- **Top radiator hose was already right**: the fan page shows it on the gearbox side. The old note was wrong. The lower stub on the radiator is 39 mm higher.
- **Checked.** 335 parts, dimensions unchanged, interface and wiring tests passed with no errors, battery, air filter and spark plug levels played to the end, moved parts measured against their neighbours. Not tried on a real phone.

## Checkpoint, 23 December 2026 (morning): true to the owner's car

- The owner wants the model **accurate to his car**, not to the range. Check parts against the B5244S4 blocks of the manual, never the B5254 turbo ones.
- **Removed `eng_cover`**, the coil cover plate. It is in Volvo's pictures for the B5254T turbo only. The car now has 335 parts.
- **Coils** now sit as in the B5244S4 ignition coil page: numbers 1 and 3 point their plug at the front and gearbox, 2, 4 and 5 the opposite way, each with a fixing ear beside the plug. `coilAt(i)` in js/engine.js is the one source for the model, the wiring and the spark plug level. The coil branch of the loom weaves over and behind them as in the same page.
- **Checked.** Loom clear of the manifold, coils and upper belt cover by ray test. Spark plug level played to the end, full interface test passed.

## Checkpoint, 23 December 2026 (night): seven levels

- **js/game.js is now the engine, js/gamejobs.js the levels.** Battery, air filter, oil and filter, front brakes, rear brakes, spark plugs, timing belt with water pump. A level is data: `focus`, `fade`, `views`, `setup(kit)` and `steps`. A step has `ids`, `tool`, `text`, `do` (`off`, `on`, `slack`, `nip`, `take`, `fit` or a function) and options such as `torque`, `star`, `wrong`, `time`, `unit`, `during`, `before`, `after`, `toolAt`.
- **Moulded-in bolts.** Nothing needed changing in the car. `kit.carve(part, test, materials)` cuts the triangles inside a region out of a copied part, and `kit.bolt()` finds a bolt by position, gives it a thread and makes it movable. Bolts the car lacks come from `kit.make()`. Engine positions are engine frame plus (1.40, 0.40, 0.12).
- **Controls.** Hold on a bolt, then slide to the next. The tool shows on the bolt. Refits show a pulsing blue outline to tap. After 12 seconds stuck, yellow rings appear. Worn parts look worn and new ones clean.
- **X-ray.** The car itself is drawn with an override material from its own scene, using layers, so nothing is copied and a level starts at once. The car goes back on quit. Picking uses boxes round every 128 triangles.
- **Saved** in this browser under `v50.game.v1`: best result, half-finished step, sound on or off. A resumed level replays the earlier steps instantly.
- **Sources.** Volvo 2004 manual, B5244S4 blocks: battery (6 and 10 Nm), rear pads and disc (pins 35, carrier 70; the 2004 bulletin says 30 for the pins), engine oil (cap 25, plug 38, about 5.8 litres), coils and plugs (10 and 25), timing belt (covers 10, pulley 35 plus 50 degrees, centre nut 300, rollers 24), coolant pump (10 for 2004 and 2005 cars), engine pad (90 and 133). Volvo gives no torque for the air box screws, so the game gives none. Read for reference, nothing copied.
- **Drawn, not confirmed.** Strap bolts on the battery, rear guide pin heads, jack, holding bar, filter element. Clutter such as looms and coolant hoses is left out of the way.
- **Testing.** Drive levels with real pointer gestures, with `renderer.render` stubbed to update matrices, and call `APP.game.frame(dt, true)` for the frames you want to see. `APP.game.reach(id)` gives a tappable point. Not tried on a real phone.

## Checkpoint, 23 December 2026: brake game gestures and x-ray

- **No tool picking.** The owner found it dull. The step's tool is already in hand: press and hold to undo, run in or torque a bolt (it finishes by itself, the owner wanted no mini game on screws), rub to clean or grease, tap for the rest. The camera stays locked until the finger lifts.
- **X-ray.** The rest of the car is merged into two meshes and drawn behind the job. It is drawn to a picture at 0.75 size and only redrawn when the camera moves. It is never tappable.
- **Testing.** Software rendering is very slow here, so drive the game with `renderer.render` stubbed to update matrices only, then render the frames you want to look at.
- **Checked** at 390 x 844: all 31 steps by real gestures with 0 mistakes, do-not-touch, star pattern, finish screen and quit, no console errors. Not tried on a real phone.

## Checkpoint, 22 December 2026 (late): mechanic game trial

- **js/game.js (new).** Jobs tab, Play: front brakes. 31 steps, pads and disc, front right, on a copy of the corner in its own scene (`APP.game` takes over the frame loop). Torque, torque, star-pattern and do-not-touch mistakes, hints.
- **Fasteners.** Wheel nuts, guide pin caps, spring clip and carrier bolt heads in `chassis.js` are marked `fx_*` with `userData.keep` so they stay movable.
- **Sources.** Volvo 2004 manual: front pads, front disc, front caliper, brake and wheel torque pages (10, 28, 120, 20 then 110 Nm). The pad page says 28 Nm for guide pins, the summary table says 30; the game uses 28. Spanner sizes are deliberately not stated.
- **Checked** at 390 x 844 (tool picking has since been replaced, see above).
- **Next if the owner likes it.** More jobs on the same engine (the step list is data), rear brakes, air filter, plugs.

## Checkpoint, 22 December 2026 (night): parts list and service log

- **js/log.js (new).** Per-part service log (last changed, cost, part number, next due, notes) in `localStorage` key `v50.servicelog.v1`, keyed by part id, so keep ids stable. JSON backup and restore, and a CSV download of every part. Nothing personal goes in the repository.
- **UI.** Info card has a Service log button. Parts tab has All parts, My log (overdue first) and Download list.
- **Checked** at 390 x 844: save, reload, backup, restore, CSV, no console errors. Not tried on a real phone.
- **Asked about, not started.** A mechanic game with every fastener. Suggested trial: front pads and discs.

## Checkpoint, 22 December 2026 (later): engine bay wiring

- **js/wiring.js (new)** builds both looms (`eng_loom`, `el_harness`) after the modules load and before `fitToBody()` and `bakeAll()`. Looms are trees of nodes and branches (`N`/`ENGINE`, `B`/`BODY`), devices are in `D`, and `W` lists 138 wires with pins, colours and purpose. Each wire is routed through the tree, sleeve thickness comes from the wires inside, and plugs show their real wire colours.
- **Flow tab, Wiring mode.** Sleeving comes off, individual wire meshes are built on first use (finer on desktop), and `APP.pick` returns `{wire}`. The info card gives colour, both ends and pins. Eight filters.
- **Sources.** Pins, colours and splices: Volvo wiring diagram TP 3990202 (S40/V50 2006), engine management five cylinder without turbo, pages 46 and 47. Branch layout: loom drawings on pages 184 and 186. Fuse list: the 2004 edition, TP 3974202. The car is a 2004, so colours could differ. Read for reference only, no page or drawing is in the repository.
- **Not confirmed.** 15 wires (starter trigger, fan feed, headlamp and horn feeds) are real circuits with no colour read yet. They are drawn black and say so. Pages to read next: 57 cooling fan, 62 power supply, 64 starting, 65 headlamps. The alternator cable route and the alternator end of its data wire are judgements. Bends, clips and lengths are reconstructed.
- **Corrected.** One knock sensor, not two. The oil pressure switch moved to the front of the block. Added: fuel rail sensor, inlet pressure sensor, vapour valve, oxygen sensor plugs, 41-way connector, earth points.
- **Checked.** `checkV50()` passes with 336 parts. Full interface test at 390 x 844 passes with no errors. Loom branches were ray tested against every other part; the remaining contacts are plugs meeting their own sensors, the bulkhead seal, the coil branch brushing the cam cover, and the front panel branch touching its cover.
- **Next.** Dash and door looms, then the run to the back of the car, then the cabin comparison with manual section 8.

## Checkpoint, 22 December 2026: rebuilt from factory drawings

Branch `claude/v50-improvements`, built on top of `claude/stoic-heisenberg-3fk9zo` (PR #4), so it contains everything in PR #4. Merged to main and live on 22 December 2026 at the owner's request. The owner's standing instruction from that date: put finished, tested V50 updates live as soon as they are ready. Notes below that say to leave work unmerged are superseded. The older sections below describe earlier states of the same files. Where they disagree with this section, this section wins.

### New source

The 2004 V50 factory manual (https://workshop-manuals.com/volvo/v50_2004_factory/fullindex/) is readable by script. Its illustrations are renders of the real parts, with an engine list on each page (use the B5244S4 blocks). Body line drawings show the 2004 to 2007 car; some pages show the 2008 facelift. The illustrations are reference only and must not be copied into this public repository. A UK 2005 SE front and rear photo (Wikimedia Commons, see research/Geometry.md), the MY05 brochure and the January 2004 plan were camera-matched to give body positions within roughly 5 to 10 mm.

### What changed

- **Body (js/body.js).** Bonnet narrows in a V to the inner corner of each headlamp and the wings carry the lamp tops. New lamps, grille, lower openings, mirrors, handles, windscreen position, belt line, shoulder line (45 mm under the glass), narrower glasshouse, raked B-post, full-width tailgate glass, S-curve tail lamps, bumper ledge and roof aerial. The rear half (X below 0) has its own surface, `Frear`, blended into `Ffront` across X 0 to -0.35. Measured glass base half-width from the plan: 0.805 at X 0, 0.799 at -0.3, 0.780 at -0.7, 0.768 at -0.9.
- **Engine (js/engine.js).** One-piece black inlet manifold over the top of the engine, separate alloy lower manifold, real timing belt route (idler, cams, water pump, tensioner), toothed pulleys, two-part timing cover, two accessory belts (crank to air-con compressor, compressor to alternator), ribbed castings, oil filter housing with oil trap, oil cooler. This settles the old auxiliary drive question.
- **Engine bay (js/bay.js).** Low air box in front of the engine with scoop, battery box, fuse box, front cover, radiator pack, electric steering pump, hoses that connect at both ends, new exhaust layout.
- **Chassis and gearbox (js/chassis.js, js/trans.js).** Undertray and liners, front and rear suspension, brakes, floor, tank, fuel and brake lines, handbrake cables, M56 casing, driveshafts.
- **Flow view (js/flow.js, new tab).** The car turns to glass and air, coolant, oil, petrol, brakes, drive or electrics are drawn moving through it. Paths are car coordinates in `FLOWS`; move them if parts move. The same file draws headlamp and tail lamp light on the floor at night.
- **Fit pass (js/fit.js).** After all modules build and before baking, `fitToBody()` moves cabin trims and front structure that stand outside the skin back inside. Add ids there if a new hidden part follows the shell.
- **Paint and light (js/core.js, js/studio.js).** Solid black under clear coat, with reflections from a studio computed ray by ray.
- **Interface fixes (js/ui.js).** The info card failed for every part with a specification table (46 parts, also on main). The view switcher and tour failed after Rear seats.

### Checks

`checkV50()` passes: 338 parts, 4513.8 x 1770.1 x 1452.1 mm, valve and piston checks unchanged. At 390 x 844 every part opened its info card and every view, tab, tour step and job ran with no console errors, in Chromium with software rendering. It has not been measured on a real phone.

### Known limits

- Cams sit 132 mm apart; the drawings suggest about 163 mm. Moving them affects the checked valve train.
- Near full lock the front tyres clip the arch liner.
- Badges are flat textures. Door bottoms are level; the real ones slope slightly.
- Sizes without a manual figure, hidden routing, lamp internals and interior trim remain reconstructions.

### Next task

Compare the cabin with the manual's section 8 pages (dashboard, console, seats, door panels), which this pass did not use.

## Earlier checkpoint (PR #4)

PR #4 is open on `claude/stoic-heisenberg-3fk9zo`. (Since merged, 22 December 2026.) Read the latest commits first. The gallery renderer, rear details, flange and valve train are complete for this pass. Main and the live Pages site have not been changed.

The owner moved the interior ahead of the auxiliary drive. Next, export the fallback gallery from this revision and add the extra cabin thumbnails to js/gallery.js alongside the rendered files.

## Cabin cameras

View → Interior has Cabin, Driver's seat, Centre console, Front seat and Rear seats. All five cameras keep their position in the cabin on a phone. The portrait field of view and aim change to keep the subject in frame. A local WebGL pass rendered all five at 1280 × 820 and 390 × 844 without GL errors and passed checkV50(). The renderer includes the four extra details as driver, console, seats and bench. The fallback UI still uses the previous views until the next export.

## Seats, belts and door cards

(Upholstery is cloth since 23 December 2026.) Both rows used stitched leather inserts with plain bolsters in a provisional charcoal finish. Each moving door carries an armrest, grab recess, switch pack, silver pull, pocket and perforated grille. The front belt tongues sit on the webbing. The rear webs follow the bench. Rays through the bright gaps beside the rear backrests hit the wheel liners. Carpet and side trim now close those gaps. A local vertex test against SHAPE.F found the right front and rear door cards, both front seats, rear belts and load trims inside the skin. checkV50() passed with 311 parts. See research/Interior.md for evidence limits.

## Centre stack and tunnel

The stack has a recessed display and CD slot, narrow vertical keypad and four rotary controls. Brushed metal continues onto the tunnel around a new rectangular gaiter. The handbrake now points forwards on the left of the cupholders as in the right-hand-drive five-speed reference in research/Interior.md. The gear lever and gaiter move together. checkV50() passed with 311 parts and new checks for the manual layout, first and reverse, pedal travel, steering wheel rotation and all four door cards.

## Driver controls

The dashboard has paired rectangular centre and outer vents, a recessed glovebox latch, an arched instrument hood and red needles. The ignition moved between the wheel and stack. The wheel now has a full lower spoke, tapered pad, switch groups and a 380 mm rim. The interior camera sits slightly inboard to show both the instruments and manual controls. See research/Interior.md for references and assumptions. Four sightlines were rendered to choose the preset. checkV50() passed with the new key position check and 311 parts.

## Cabin sightlines

The old trim solver reached zero body width above the windscreen and routed both A-pillars within 58 mm of the car centreline. Rays from the driver camera hit the trims through the middle of the glass. The interior now uses the same windscreen edge function as the body. The closest trim vertex is 509 mm from the centreline. The 26 mm rearward and downward and 25 mm inward offsets are reconstructed. The B- and C-pillar section helper now takes the existing vector directly, fixing collapsed profiles. A local field test found no vertices of those three pairs outside the skin. The original blocked rays now reach the windscreen. checkV50() passed on the new mesh with 311 parts. js/checks.js now guards the opening. The gallery still shows the previous cabin.

## Deferred mechanical work

Check the auxiliary drive in js/engine.js against P28 in research/Parts-diagrams.csv and research/Part-numbers.csv. The model uses one path from crank to compressor, alternator and tensioner. P28 lists two candidate belts (30777530 and 30777531) and two tensioners. Confirm the early 2.4i application, groove planes and routing before changing the model. If unconfirmed, record the missing evidence. The historic comparison and model-parts CSVs remain baseline snapshots.

## Valve train on PR #4

This work is on `claude/stoic-heisenberg-3fk9zo`, unmerged. Keep PR #4 open for the owner. All 60 fallback views and the part catalogue were regenerated for the valve train in dcac869. A separate spin18 export produced byte-identical image and catalogue files in the same browser. At 390 × 844 with WebGL disabled, Chromium loaded all 48 angles including wraparound and all 12 detail views. Both tappet entries showed the revised values in the 311-part catalogue.

The nominal figures come from the existing W193 transcription in research/Dimensions.csv (engx11, engx13 and engx14). This is a 2005 North American workshop reference. Applicability to the particular UK engine remains to be confirmed.

| Dimension | Inlet | Exhaust |
|---|---:|---:|
| Overall valve length | 102 mm | 101.05 mm |
| Head diameter | 31 mm | 27 mm |
| Stem diameter | 5.94 mm | 5.94 mm |
| Valve face | 45.5° | 45.5° |
| Tappet diameter | 32 mm | 32 mm |
| Peak lift | 8.68 mm | 9.05 mm |

In js/engine.js the same lobe points now define the rotating mesh and the position of each flat bucket. The two shafts rotate at half speed. Inlet advance acts on the shaft and its followers together. The springs compress between fixed supports and moving retainers. Both the guide and the hollow tappet follow the valve axis. The head gasket now has five cylinder openings.

Reconstructed in the engine frame, in mm. The seats moved from X ±27 to ±20 and Y 230.5 to 237.5 to fit the valve heads inside the bore and clear the piston crown. The paired offsets along Z remain ±18. The cam axes moved from Y 335 to 346 to fit the longer stems and bucket caps. The pulley centres, bearing ladder, timing belt and guard follow those axes. The cam base radius (16), flank shape, event timing, seat widths, port reliefs, guides, retainers and spring dimensions are model choices. The 45.5° angle applies to the valve face only. These checks provide no service clearance or real engine timing data.

Chromium with SwiftShader passed checkV50() with 311 parts and unchanged body measurements. js/engine-checks.js sampled 720° of crank rotation in 2° steps at 0° and 20° inlet advance. Every valve reached its nominal lift, every spring stayed on its retainer and all 20 baked lobes tracked their buckets to within 0.001 mm. The smallest sampled vertical gap was 0.628 mm, conservatively extending the top of the modelled carbon layer across the entire piston. A separate local sweep at 1° crank increments for all 21 integer advance settings from 0° through 20° returned the same minimum and a maximum cam contact error of 0.00062 mm. The separate 1° piston sweep measured 90 mm travel on all five cylinders and no measurable pin offset. Thirteen cutaway frames rendered without WebGL errors. A body field check placed the timing cover and pulleys inside the skin even with a 30 mm upward allowance.

## Rear crank flange

On PR #4 the original 84 mm flange and 72 mm timing-end openings are unchanged. In js/engine.js both rear half-bores use a shared radius derived from the flange. It allows 0.05 mm radial clearance at the closest point of each polygon flat, accounting for the 16 segments in each half. That gap is a modelling choice. No factory rear bore or seal dimensions are established here.

The new js/engine-checks.js reads the baked flange and both faces of each end plate. On the previous mesh it reported 6.173 mm interference at the flats. On this mesh checkV50() in Chromium reported 0.050 mm clearance at both halves, 311 parts and the same outside dimensions.

## Gallery renderer on PR #4

Work continues on `claude/stoic-heisenberg-3fk9zo` from 9a29028. Leave PR #4 open for owner approval. Follow README.md to run scripts/render_gallery.py. It uses the workshop's test API and the earlier orbit camera formula. Frame 0 is front three-quarter, 6 is the driver's side, 18 is the rear and 42 is the front. Render all frames after body changes and refresh affected views after mechanical changes.

Chromium with SwiftShader passed checkV50() on the starting mesh (311 parts, 4514.39 × 1769.97 × 1452 mm). The script in 680bb38 rendered the full gallery. All 60 images decoded at 1280 × 820, the contact sheet showed the full orbit without clipping, and the catalogue contains 311 named parts.

## Rear lamp and bumper checkpoint

In js/body.js the previous projection pushed the middle of the lamp foot up to 739 mm and the upper seam down to 933 mm. Horizontal rays now hold the shared lower edge at 640–648 mm and the shoulder seam at 1035–1040 mm. The upper bumper uses the same projection between its boundary curves. A local check of triangle winding against the body field found one reversed triangle per side on the old upper bumper and zero on either revised patch. The rear, right three-quarter and under-lamp close-ups were inspected.

The red cells now surround one continuous lower clear band. The circular reverse lens follows the corner, the outboard indicator flashes independently, and reverse no longer illuminates the plate lamps. The separate upper clear insert visible in the early UK SE reference is retained. See the Vauxford rear reference in research/Geometry.md. The exact insert, lens centre, fluting and seam heights are reconstructions.

The two parking sensors sit below the grey insert. The sensor diameter (24 mm including rim), centres (440 mm high, 320 mm either side of centre) and black end return sections are illustrative. There are no measured locations for them in the project. The source for the existing measurements is owner supplied photos (not in the repository). Do not infer factory dimensions from this trim.

Chromium with SwiftShader passed the extended checkV50() including the reverse, plate lamp isolation and brake light checks. The 311 parts measure 4514.15 × 1769.97 × 1452 mm excluding mirrors, handles and rails. The full gallery was rendered again with the revised rear. The rear, both three-quarter views and the night lights were checked. The mechanical views were refreshed again after the valve changes.

## Rebuilt exterior

The 2004 UK Volvo V50 2.4i SE has right-hand drive, a five-speed manual and 311 selectable parts. The current branch includes the revised door openings and hinges, front and rear glass, roof rails, side and interior pillar trims, grille and lower intakes, lamp housings, hatch, rear bumper and sculpted wheels. See research/Geometry.md for the drawings, photographic references and estimated stations. All 48 exterior frames and 12 other views have been rendered again.

## Grille-to-headlamp gap

On branch `claude/stoic-heisenberg-3fk9zo`, restarted from main at 68db90e. Not merged yet.

In the brochure front elevation, the body-coloured gap between the grille surround and each lamp's inner edge is about 0.15 of the grille width (42 to 44 px against 281 px). Grille and lamp ends sit at almost the same depth, so the ratio does not depend on the camera. On the model's 0.70 m grille that is a gap of about 105 mm. The model had 35 to 50 mm.

Changes in js/body.js:

- `C.lampIn` and the first points of `C.lampTop` and `C.lampBot` move the lamp's inner end out to z ≈ 0.455 m.
- `grilleTop` and `grilleBot` now run out to the new lamp corners. The existing painted surround between the grille aperture and the grille edges fills the gap, so no new panel was needed. The bonnet front edge and the bumper top edge follow automatically.
- The inboard high-beam unit is narrower (75 mm) and centred at z = 0.503 m. The projector (60 mm radius) and the main reflector (44 mm radius) move outboard slightly to stay inside the shorter lamp.
- Unchanged: the grille, the level lamp tops, the bonnet centreline and all heights. The brochure suggests the lamp's inner top may sit about 40 mm above the grille top, but that depends on the unknown camera height.

Checks: in the model's front view the gap is now 33 px against a 224 px grille (0.147). With the trim included, the lamp starts at z = 0.436 m. `checkV50()` passed with 311 parts and no errors, and the panel clearance list is identical to main.

## Headlamps and bonnet front corners

Merged to main in pull request #3 (68db90e) and live on Pages. The owner asked for exterior work first. This session can reach volvoclub.org.uk and Wikimedia Commons. See research/Geometry.md for the overlay method.

Before the change, the model's headlamps swept steeply upward: the top edge climbed from 0.726 m beside the grille to 0.837 m at the outer corner, and the rear end sat at x = 1.721 m. In the UK MY05 brochure profile the lamp top is level at about 0.73 m, the lower edge tapers up to a tip above the front of the wheel arch at x ≈ 1.63 m, and the brochure front elevation and Commons front photo both show level lamp edges. The bonnet centreline already matched the brochure silhouette to within about 20 mm, so the error was only at the outer front corners.

Changes:

- js/body.js `hBonnet`: a `corner` term lowers the outer front corners by up to 90 mm, fading out behind x = 1.45 m and inboard of 0.40 m. The bonnet centreline, cowl, struts and engine clearance zones are unchanged.
- js/body.js `C.lampTop`, `C.lampBot`, `C.lampRear`, `C.bonSide`: the lamp opening now has a level top edge, a lower edge tapering to the rear tip, and the bonnet side line starting at the new corner. The wing-to-bumper joint is now the short line from the lamp tip to the arch.
- js/chassis.js front strut tower: the upper apron box now ends at x = 1.72 m and the sloping upper rail drops to 0.69 m at x = 1.85 m, so neither shows through the lowered corners.

Measured from the built mesh, including the lamp trim: the lamp top now sits between 0.719 and 0.752 m from x = 1.65 to 2.10 m, and the rear tip is at x = 1.625 m.

## Main journals and piston pins

These changes from [pull request #2](https://github.com/detailedfoil/detailedfoil.github.io/pull/2) are on main as of 5f369b5.

Before the change, js/engine.js modelled 64 mm main journals in 64 mm housing bores, with the shells overlapping the bulkheads and caps. Pins were 22 × 66 mm in a 22.4 mm small end, with no piston bosses. W193 (engx18 and engx09, transcribed in research/Dimensions.csv) gives 65 mm journals and 21 × 57 mm pins. The workshop site itself was not reachable from the session, so the repository transcription was used.

The dimensions in `js/engine.js` use metres. The following figures are in millimetres.

- `MAIN_R` gives the six 65 mm crank journals a radius of 32.5 mm.
- `PIN_R` and `PIN_L` set each piston pin to 21 mm diameter and 57 mm length.
- The 68 mm housing bore, 65.1 mm shell bore, 21.1 mm connecting rod small-end bore and 21.1 mm pin boss bores are modelling assumptions. The 0.05 mm radial gaps let the parts move in the model. The reference table gives the nominal shaft and pin diameters only.
- Each pin boss extends 12.5 to 28.5 mm from the cylinder centreline and connects to the underside of the crown. Its outer profile is reconstructed.
- The 50 × 26 mm crankpins, 45 mm throw, 90 mm stroke, 147 mm rod centres and 83 mm bore are unchanged. The comparison and parts CSVs record the earlier model.

## Piston rings and skirt

Merged to main in pull request #3 (68db90e).

Before the change, the three rings were 1.6 mm open bands at 83.1 mm OD. That is 0.1 mm larger than the 83.0 mm liner, so they cut into it. The piston had no grooves and was 82.8 mm from crown to skirt.

Changes in js/engine.js, named in `E` (figures in millimetres):

- `RINGS`: the top, second and oil rings are 1.2, 1.5 and 2.0 mm wide (W193 engx08). They are now solid rings, each in its own groove cut into the piston lands.
- `RING_OR`: the ring OD is 82.99 mm, 0.005 mm radially inside the 83.000 mm bore (the bottom of class C, engx04). The rings meet the bore without overlapping it.
- `SKIRT_R`: below the oil ring groove the skirt is 82.955 mm, the middle of class C (82.950 to 82.960, engx06), to match the modelled class C bore. The lands stay at 82.8 mm.
- Selecting a piston now lists its ring widths, pin size and skirt class.
- Reconstructed, not in the research: the ring centres (25.5, 20.5 and 15.5 mm above the pin axis, unchanged), the 3 mm radial ring wall, the 3.2 mm groove depth, the 0.02 mm axial groove clearance and the land diameter. Ring end gaps are not modelled.

## Front plan shape

Branch `claude/stoic-heisenberg-3fk9zo`, not merged. The front corners were up to 205 mm too wide in plan against the January 2004 drawing. In js/body.js, `S.af` (corner depth) is now about 0.61 m at every height, up from 0.30 to 0.41 m at bumper height, and `S.nf` is 2.35 to 2.5, down from about 3. `S.wmax` tapers from 0.8745 m at X 1.62 to 0.805 m at X 2.4. Length, width and height are unchanged and `checkV50()` passes.

| X (m) | 2.188 | 2.151 | 2.115 | 2.078 | 2.042 | 2.005 | 1.969 | 1.932 | 1.895 | 1.859 | 1.822 | 1.786 | 1.749 | 1.713 | 1.676 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Drawing | 210 | 423 | 509 | 576 | 630 | 671 | 703 | 727 | 751 | 776 | 792 | 815 | 836 | 855 | 864 |
| Before | 408 | 609 | 714 | 756 | 804 | 825 | 846 | 862 | 868 | 874 | 876 | 877 | 880 | 885 | 878 |
| Now | 271 | 407 | 506 | 569 | 628 | 664 | 703 | 741 | 767 | 793 | 818 | 833 | 850 | 869 | 869 |

Half-widths in mm, measured from stroke centres. The drawing strokes are about 6 mm wide. Apart from the bumper tip (61 mm, two pixels from the end of the drawing), every station is now within 26 mm.

Four chassis parts that sat inside the old square corner were pulled in, so they no longer show through the bumper. The impact bar in js/chassis.js is now straight across the middle and swept back at the ends, with shorter crash boxes. The lower corner plate moved 95 mm back, the side returns stop at 0.70 m, and the lower apron plate in the strut-tower group ends 25 mm inside the corner.

The owner asked to keep to body shape for now and fit parts later. Still to fit, found with a front depth map of the bumper, wings, headlamps and bonnet against every vertex of the other parts: the washer bottle (`el_washer`, js/bay.js) stands 77 mm in front of the back of the left lower intake, so it shows through the opening. The undertray's shaped valance (`ch_undershield`) is 37 mm proud at the corners. The upper tie bar (`ch_slam`) is 4 mm above the narrower bonnet corners near the headlamps. The upper rail in `ch_tower_f*` is 5 mm behind the headlamp backs.

## Rear plan shape

Branch `claude/stoic-heisenberg-3fk9zo`, not merged. Up to the shoulder line the rear was up to 195 mm too wide in plan. The drawing shows a nearly flat bumper face, a rounded corner, and sides that taper from the rear wheels at about 0.2 m per metre. In js/body.js, `F()` now gives the rear corner a flat face of ±`S.zr0` (0.44 m), with an elliptical corner (`S.ar` 0.52 m, `S.nr` 2.0) beyond it. `S.wtr` narrows the lower body behind the rear wheels. Both fade out between 0.95 and 1.25 m, so the roof, glasshouse, tailgate top and roof rails keep their earlier shape. Applying the taper at roof height had dropped the roof edge, rail mounts and tailgate hinge points down the body, because they are placed at fixed widths.

| X (m) | −2.296 | −2.247 | −2.198 | −2.150 | −2.101 | −2.052 | −2.003 | −1.955 | −1.906 | −1.857 | −1.808 | −1.760 | −1.711 | −1.662 | −1.613 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Drawing | 522 | 540 | 616 | 660 | 692 | 718 | 741 | 760 | 776 | 791 | 797 | 810 | 821 | 833 | 841 |
| Before | 569 | 735 | 807 | 850 | 865 | 873 | 875 | 868 | 869 | 869 | 870 | 875 | 878 | 880 | 880 |
| Now | 518 | 578 | 625 | 669 | 705 | 722 | 745 | 766 | 780 | 794 | 805 | 814 | 825 | 834 | 846 |

The tail lamps now wrap round the corner onto the side at X −1.98 m (`XL` in the rear-end curves), instead of −2.10 m, which now lies on the corner. The bumper side edge and the red shoulder strip were moved to match. The fuel filler pocket and cap are now placed on the skin and turned to the tapering quarter, instead of at a fixed z.

Still to fit at the rear, from a side depth map of the body panels against every other vertex: boot side trims (`in_boot_trims`) 160 mm proud of the narrower quarters, load floor (`in_loadfloor`) 135 mm, rear bumper reinforcement (`ch_rear`) 118 mm, D-pillar trim (`in_pillar_d`) 84 mm, rear arch liner (`ch_liner_rr`) 67 mm, filler neck (`ch_neck`) 39 mm and load cover (`in_loadcover`) 13 mm. Until they are refitted they show through the rear quarters, so judge the body shape with `APP.test({ hideParts: ['in_pillar_d', 'in_boot_trims', 'ch_rear'] })`.

## Rear profile, lower half

Branch `claude/stoic-heisenberg-3fk9zo`, not merged. The side drawing (628 mm load sill, 685 mm tailgate opening) and measurements from owner supplied photos (not in the repository) both show the bumper standing proud of the tailgate as a load ledge. The model had the tailgate panel almost flush with the bumper and 5 to 9 cm too far back. In js/body.js, `S.xtr` (the rear end's x at each height) now steps forward by about 70 mm between 0.59 and 0.64 m, holds the tailgate panel at about −2.224 m up to 0.95 m, and sweeps the lower bumper forward below 0.33 m. The tailgate's lower edge, the tail lamp feet and the bumper side edge moved up from 0.625 to 0.64 to 0.648 m. The number plate, handle bar, chrome strip, VOLVO letters and plate lamps now follow the tailgate skin with `rearHit` instead of fixed x values.

| Height (m) | 0.248 | 0.285 | 0.323 | 0.546 | 0.621 | 0.658 | 0.732 | 0.807 | 0.918 | 0.993 |
|---|---|---|---|---|---|---|---|---|---|---|
| Drawing x | −2.162 | −2.241 | −2.265 | −2.284 | −2.229 | −2.229 | −2.204 | −2.198 | −2.217 | −2.198 |
| Before | −2.270 | −2.297 | −2.304 | −2.309 | −2.287 | −2.283 | −2.282 | −2.288 | −2.278 | −2.269 |
| Now | −2.187 | −2.247 | −2.270 | −2.301 | −2.248 | −2.226 | −2.224 | −2.230 | −2.220 | −2.222 |

The drawing's −2.198 at 0.77 to 0.84 m is the plate recess line. The ledge and the bumper face between 0.46 and 0.63 m were refitted later; see Rear bumper and tailgate details. The old scuff strip at 0.57 m is replaced by the grey rub strip described there.

The glass, roof end and spoiler above 1 m are covered under Upper rear below.

## Rear corners: lamp feet and bumper step

Branch `claude/stoic-heisenberg-3fk9zo`, not merged. Moving the tailgate panel forward also pulled the rear corners forward at lamp height, so the outline at X −2.0 to −2.2 m fell 20 to 50 mm inside the plan drawing. Measurements from owner supplied photos (not in the repository) also show the foot of each tail lamp standing about 5 to 6 cm further out than the bumper corner below it. The rear corner in `F()` is now fitted separately at the two heights, using the exact field outline (bisection on `F`, not mesh bins):

- Lamp height (0.64 to 0.95 m): flat face ±0.54 m (`S.zr0`), corner 0.54 m deep (`S.ar`), exponent 2.55 (`S.nr`). The face edge now sits just outside the tailgate's side edge (0.565 m).
- Bumper height (up to 0.59 m): flat face ±0.48 m, corner 0.52 m deep, exponent 1.7, and `S.bst` narrows the lower body by 45 mm from X −2.06 m back, fading to nothing at −1.83 m by the wheel arch. The step fades out between 0.575 and 0.64 m, so it sits under the lamp feet.

| X (m) | −2.296 | −2.247 | −2.198 | −2.150 | −2.101 | −2.052 | −2.003 | −1.955 | −1.906 | −1.857 |
|---|---|---|---|---|---|---|---|---|---|---|
| Drawing | 522 | 540 | 616 | 660 | 692 | 718 | 741 | 760 | 776 | 791 |
| Lamp height | | | 624 | 664 | 695 | 721 | 743 | 762 | 778 | 791 |
| Bumper height | 510 | 551 | 598 | 611 | 638 | 668 | 698 | 727 | 756 | 785 |

The lamp feet now stand 50 to 57 mm proud of the bumper between X −2.0 and −2.15 m. Earlier plan tables in this file used 10 mm mesh bins widened by one bin either side, which reads up to about 10 mm wide at the corners; this table does not. With the plate camera refitted to the plate's new position (face at X −2.218 m), the model's right lamp and bumper corner now sit on the photo's within about 10 px at half resolution.

The upper part of the rear bumper is split at the scuff strip (0.57 m) into its own patch at 6 mm resolution (`bumpRS`), because the single patch folded in the step. A small crinkle at the top edge was corrected in the later rear lamp and bumper checkpoint. The rear corner parameters fade back to the earlier ones between 0.95 and 1.25 m; the corner shoulder above the lamps is about 50 mm fuller than before at 1.08 to 1.13 m. Roof edge, rail mount and tailgate hinge heights are unchanged.

Done: the parts that stood out of the rear after this change are refitted; see Parts refitted to the new body.

## Upper rear: roof end, raked glass and spoiler

Branch `claude/stoic-heisenberg-3fk9zo`, not merged. Measured on the outer edge of the side drawing's silhouette, the roof rolls off behind X −1.6 m and the tailgate glass is raked about 35° from vertical. The model had a near-upright glass and the roof and spoiler running 10 to 23 cm too far back above 1.3 m. In owner supplied photos (not in the repository), with the plate camera, the spoiler lip and the top of the visible glass sat about 35 px (half resolution) too high. (The earlier profile script took an inner line of the drawing above 1 m, so its numbers there were wrong; this table uses the outer edge.)

In js/body.js, `S.hr0` (roof centreline) now falls from 1.436 m at X −1.6 to 1.377 m at −1.9 and 1.28 m at −2.1, and `S.xtr` above 1 m follows the raked glass. The tailgate hinge line is one constant, `XH` (−1.85 m, was −1.985), used by the roof channels, `R.TGC`, the roof's rear edge and the tailgate's top edge; the tailgate pivots at (XH − 0.01, 1.405). The glass top is lowered to 1.30 m, the demister lines fit inside it, the spoiler sits on the new corner with its lip at about (−1.94, 1.35), the stop lamp is under the lip, and the roof rails' rear mounts moved from −1.825 to −1.70 m.

| Height (m) | 0.968 | 1.042 | 1.117 | 1.191 | 1.266 | 1.315 | 1.340 | 1.365 | 1.390 | 1.415 |
|---|---|---|---|---|---|---|---|---|---|---|
| Drawing x | −2.204 | −2.174 | −2.131 | −2.076 | −2.016 | −1.973 | −1.955 | −1.930 | −1.863 | −1.693 |
| Before | −2.215 | −2.198 | −2.179 | −2.117 | −2.121 | −2.082 | −2.076 | −2.114 | −2.097 | −2.070 |
| Now | −2.215 | −2.188 | −2.123 | −2.076 | −2.005 | −1.985 | −1.958 | −1.943 | −1.869 | −1.708 |

With the same camera, the model's spoiler lip and glass top now land within about 10 to 15 px of the photo's. The tailgate opens fully without the panel or struts parting from their pivots. The roof's highest point (1452 mm) is unchanged.

The headliner and D-pillar trims had stood 318 and 276 mm out of the shorter roof end; they now follow the skin (see Parts refitted to the new body), so no parts need hiding to judge the body. The tailgate struts' upper ends had stood about 40 mm behind the skin, beside the glass; they now sit 27 mm inside it at (−1.97, 1.212).

## Rear bumper and tailgate details

Branch `claude/stoic-heisenberg-3fk9zo`, not merged. Read again with a script on the outer edge of the side drawing's lines, the load ledge slopes back from 0.633 m (X −2.229) to about 0.565 m, and the bumper's fullest point is a band at 0.49 to 0.55 m, drawn with edge lines at 0.49, 0.55 and 0.565 to 0.571 m that run forward along the bumper side to about X −2.06. The model's ledge sat 20 to 35 mm too far back between 0.59 and 0.62 m. `S.xtr` now follows the drawing there:

| Height (m) | 0.465 | 0.521 | 0.577 | 0.596 | 0.614 | 0.633 |
|---|---|---|---|---|---|---|
| Drawing x (outer edge) | −2.314 | −2.326 | −2.284 | −2.259 | −2.235 | −2.229 |
| Before | −2.313 | −2.303 | −2.296 | −2.285 | −2.263 | −2.238 |
| Now | −2.305 | −2.306, strip face −2.313 | −2.286 | −2.262 | −2.241 | −2.231 |

The drawing's band at 0.52 to 0.54 m stands 1 to 2 px (6 to 12 mm) behind its own 4514 mm length line, so the model puts the rub strip's face on the length line and the painted face 7 mm in front of it.

Measurements from owner supplied photos (not in the repository), projected using the camera fitted to the plate, put the grey textured plastic at about 0.485 to 0.585 m across the back and 0.48 m out each side. In the three-quarter photos its top edge sits about 6 cm below the lamp feet. It is the rub strip itself, and its top shelf reads as a ledge from above. The model now has:

- A grey textured rub strip in one piece across the back (z ±0.48, 0.484 to 0.572 m, 7 mm proud). The body-colour moulding at 0.512 m now runs only outside |z| 0.45 m, round the corners to the wheel arches. Its two halves used to taper into the skin at the centre and left a notch.
- Badges back-projected from the most square-on photo: VOLVO in serif capitals at 0.892 m on the bar, 168 mm wide; V50 at (0.749 m, z −0.479), 104 mm wide; 2.4i at (0.755 m, z 0.525), 68 mm wide. Heights hold within about 5 mm. Side positions hold within about 20 mm, as the phone lens is not calibrated. The VOLVO letters measured 24 mm left of the plate's centre, so the plate may be mounted off centre; the letters stay centred.
- The handle bar is a slim moulding about 12 mm proud of the skin (was 28 mm) and 765 mm wide (was 715 mm). It shows no chrome strip on the owner's car, so none is drawn. The plate lamps sit under the bar.

See the later rear lamp and bumper checkpoint for the sensors and black end rims. The crease at about 0.42 m remains unmeasured.

## Parts refitted to the new body

Branch `claude/stoic-heisenberg-3fk9zo`, not merged. js/body.js exports `SHAPE` (the body field `F` and its shape curves `S`). js/interior.js and js/chassis.js import it instead of keeping their own copy, so trims follow the current skin:

- interior.js: `BS` is now `SHAPE.S` (the old copy had the earlier roof and rear). `bodyW(x, y)` solves the outer half width on the field by bisection. The headliner and D-pillar trims follow the new roof end. The load cover's blind, bar and end caps are sized from the boot width at X −1.935 m.
- chassis.js: `keepInside` clamps a part's vertices to the skin's half width less a gap (rear arch liners 8 mm, bumper reinforcement `ch_rear` 12 mm). `keepBehind` clamps the front undertray 60 mm and the front reinforcement 20 mm behind the bumper skin. The filler neck now starts at the skin under the filler cap. The bonnet slam tie bar is 6 mm lower.
- bay.js: the washer reservoir sits 90 mm further back, out of sight through the left lower intake.

Side depth map after the refit (positive is inside the skin): bumper reinforcement 10 mm, headliner 19 mm, D-pillar trims 23 mm, boot side trims 24 mm, boot sill 26 mm, load cover 41 mm, load floor 41 mm, filler neck 43 mm. The rear arch liner reads −22 mm at its lip flange, which is the arch opening's flange and not a part through the paint. Rays from behind between 0.32 and 0.75 m meet only body panels. At the front, the washer reservoir is gone from the depth map; the undertray and slam panel still read outside at about 0.205 m, below the bumper line, where the map is unreliable, and renders show them tucked under.

## Exterior backlog and decisions

Body shape first, then fit the parts. The owner prefers this order, so parts are refitted once, after the shape settles.

1. Checked, left as is: both axle stations are about 22 mm per side wider in plan than the drawing (model 878 to 880 mm, drawing 853 to 858 mm). The model's tyres reach 874.9 mm (front) and 872.9 mm (rear) from the centreline, which the published tracks (1535 and 1531 mm) and 205 mm tyres put there. Narrowing the body to the drawing would leave the tyres about 2 cm outside it, so the drawing is taken to be narrow at the axles.
2. Done: the top of the tailgate now follows the side drawing (see Upper rear).
3. There is no orthographic front or rear elevation. The front uses the UK brochure photo. Rear measurements come from owner supplied photos (not in the repository). A camera was fitted to the number plate (520 × 111 mm) in the most square-on photo, the model was rendered from the same camera, and the two were compared:
   - The tail lamps run from the bumper ledge up to the underside of the roof spoiler, as the model already has.
   - The bumper carries a wide, flat load ledge with a grey protective strip, standing proud of the tailgate's lower edge. From the camera it reads about 8 cm deep. The model's bumper top is a narrow edge. Done: see Rear profile, lower half.
   - The spoiler is deeper and the visible glass top lower than the model's. The spoiler's rear face plus the glass's black band is about 110 px taller in the photo, roughly 8 to 12 cm. Done: see Upper rear.
   - The bumper's lower edge sits about 4 to 5 cm higher than the model's. The lower bumper now sweeps forward to the drawing, which lifts its visible lower edge.
   - Both the old square rear and the new taper were tested over a range of focal lengths, since the photos carry no EXIF data. The old rear is too wide at every one. The foot of each tail lamp stands about 5 to 6 cm further out than the bumper corner below it. The plan drawing fixes the outer outline, so the lamp foot should carry that outline, and the bumper corners should step in under it between X −2.0 and −2.2 m. Done: see Rear corners.
   - A square-on photo from 4 to 5 m behind at about 1 m height, on the 1× lens, would pin the focal length down and confirm the step.
4. Done: the parts are fitted to the new body (see Parts refitted to the new body). The 48 turntable framings and 12 detail views now have a committed renderer (see README.md).
5. Done: rear parking sensors, rub strip ends, bumper top and lamp optics. See the rear lamp and bumper checkpoint for evidence limits.

The bonnet inner panel is 30 mm deep, so it overlaps the release cable (12 mm below the skin) and the slam panel (20 mm below the skin). This is hidden while the bonnet is closed.

The rear crank flange and valve train have been updated. The auxiliary drive is next. See the current checkpoint at the top.

## Verification

Rear bumper details and parts refit, tested in headless Chromium with SwiftShader: 311 parts, no build or console errors, and `checkV50()` passed (body length 4514 mm). The rear profile was read again on the outer edge of the side drawing (table above). Camera-matched renders at full resolution were compared with the square-on view from owner supplied photos (not in the repository) for the badges, bar, plate and rub strip, and a three-quarter render with the three-quarter photos. Side depth maps front and rear and rays from behind were checked (see Parts refitted to the new body). The closest-contact list is unchanged: only the door frames, cowl, sides and firewall at x < 1.06 m.

Upper rear, tested in headless Chromium with SwiftShader: 311 parts, no build or console errors, and `checkV50()` passed (body length 4514 mm, roof height 1452 mm). The rear silhouette was compared with the outer edge of the side drawing (table above), the camera-matched render with owner supplied photos (not in the repository), and the tailgate was opened and compared with the previous checkpoint.

Rear corners, tested in headless Chromium with SwiftShader: 311 parts, no build or console errors, and `checkV50()` passed (body length 4514 mm). Exact field outlines were compared with the plan drawing (table above), the side profile is unchanged from the previous checkpoint, and rear, three-quarter, side, close-up and wireframe renders were checked with the rear interior and chassis parts hidden.

Rear profile, lower half, tested in headless Chromium with SwiftShader: 311 parts, no build or console errors, and `checkV50()` passed (body length 4514 mm). A ray profile of the rear at 37 mm height steps was compared with the side drawing (table above). Rear three-quarter, side and close-up renders with the parts listed under the rear plan shape hidden show the ledge, and the plate, handle and badges seated on the tailgate.

Rear plan shape, tested in headless Chromium with SwiftShader: 311 parts, no build or console errors, and `checkV50()` passed. In the orthographic overlay on the January 2004 plan drawing, both ends now follow the drawn outline. Roof edge, rail mount and tailgate hinge heights match the earlier build within 10 mm. Rear close-ups were compared before and after, with and without the parts listed above.

Front plan shape, tested in headless Chromium with SwiftShader: 311 parts, no build or console errors, and `checkV50()` passed. Front, three-quarter, plan and close-up renders were compared before and after. The bonnet and wing height map shows the same contacts at x < 1.06 m as before, plus the tie bar noted above.

Headlamps and bonnet corners, tested in headless Chromium with SwiftShader: 311 parts, no build or console errors, and `checkV50()` passed (dimensions, opening panels, mirror, steering and indicators). In a side render matched to the brochure profile at the wheel centres, the model lamp now lies on the photo lamp. A 5 mm height map of the bonnet and wings, checked against every engine bay and chassis vertex, found no part above the closed panels in the changed area. The only contacts are at x < 1.06 m (door frames, cowl and firewall at the windscreen base) and match the unchanged code. Close-ups of the lamp, cowl corner, wing side and open bonnet were compared before and after. A speckled line along the bonnet-to-wing join near the cowl is present in both and was not changed.


Piston rings, tested in headless Chromium with SwiftShader: 311 parts, no build or console errors, and `checkV50()` passed. In the cutaway, over 720° in 5° steps, every piston travelled 90 mm, the pins stayed on the small ends and the big ends on the crankpins (zero offset). Sampled every 90°, no piston, ring or boss vertex came further than 41.495 mm from its cylinder axis, inside the 41.5 mm liner radius. A close-up with the block hidden shows the three rings in their grooves, widening from top to bottom. The fallback gallery images were not rendered again.


Claude tested the engine in Chromium with SwiftShader at 5° intervals over 720°. The rod ends stayed aligned with the piston pins and crankpins. The 1.5 mm axial gap on either side of each 22 mm small end comes from the geometry. The piston skirt hides the bosses in the assembled cutaway. The fallback images still show the previous internal geometry.

ChatGPT independently loaded commit 4608f2e from this branch, matched all 100 files against GitHub and ran `checkV50()` with WebGL. All 311 parts loaded. Mesh checks confirmed the six 65 mm main journals and five 21 × 57 mm pins. At 1° intervals over two revolutions, all five pistons travelled 90 mm and the small ends remained aligned with the pin centres. Thirteen cutaway frames rendered without WebGL errors. These checks verify model geometry and motion. They do not establish real bearing or pin clearances.

## Exterior checks

The local WebGL test loaded 311 parts with no module errors. Measured length, body width and roof height round to 4,514 × 1,770 × 1,452 mm, excluding handles, mirrors and rails. Wheelbase is 2,640 mm. Front and rear tracks measure 1,535 and 1,531 mm. The pivot, steering and indicator tests in js/checks.js passed. All 48 turntable frames and eight detail views were rendered again.

## Remaining uncertainty

Body curves, hidden components and small trim details are reconstructed. The 17-inch Sculptor wheels with 205/50 R17 tyres are the UK SE brochure default. The particular car’s wheels and black paint code are unconfirmed. The comparison and parts CSVs record the earlier model. Keep them for reference.

## Handing over

Update this file with the latest checks, remaining work and any unfinished branch. Push each working checkpoint early. Only pushed work is available to the next session. Keep edits inside v50/ and keep personal identifiers, private photos and third-party photo archives out of the repository.
