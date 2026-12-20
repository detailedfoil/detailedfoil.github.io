# Current V50 handover

## Exterior checkpoint on main

The 2004 UK Volvo V50 2.4i SE has right-hand drive, a five-speed manual and 311 selectable parts. The exterior update covers the bumpers and body sides, grille and badge, quarter glass, headlamps, tail lamps, door mirrors with working indicators and five-spoke wheels. The gallery and parts list have been refreshed. Before editing, check remote branches, recent commits and open V50 pull requests for newer work.

## Engine checkpoint: main journals and piston pins

Branch `claude/stoic-heisenberg-3fk9zo`, started from main at 82b2554. Not merged yet.

Before the change, js/engine.js modelled 64 mm main journals in 64 mm housing bores, with the shells overlapping the bulkheads and caps. Pins were 22 × 66 mm in a 22.4 mm small end, with no piston bosses. W193 (engx18 and engx09, transcribed in research/Dimensions.csv) gives 65 mm journals and 21 × 57 mm pins. The workshop site itself was not reachable from the session, so the repository transcription was used.

Changes, all in js/engine.js and named in `E`:

- `MAIN_R` 32.5 mm: six crank main journals at 65 mm.
- `MAIN_HSG` 34 mm: block bulkhead and bedplate cap bores at 68 mm, so the brass shells (65.1 to 68 mm) seat in the housings instead of passing through them. W193 does not give the housing bore, so the 1.45 mm shell wall is a reconstruction.
- `PIN_R` and `PIN_L`: 21 × 57 mm pins. Rod small end bore is now 21.1 mm.
- New piston pin bosses with a 21.1 mm bore, from 12.5 to 28.5 mm either side of the cylinder centreline, bridged to the crown underside. The bore is verified. The outer boss shape is reconstructed.
- Unchanged: 50 × 26 mm crankpins, 45 mm throw (90 mm stroke), 147 mm rod centres, 83 mm bore. The comparison and parts CSVs still record the earlier model.

## Next task

Piston rings in js/engine.js. Compare the three ring grooves with the W193 ring widths in research/Dimensions.csv (1.2, 1.5 and 2.0 mm, engx08) and the 83 mm bore classes. Keep the 21 × 57 mm pins, bosses and 90 mm stroke. Check the cutaway through two revolutions. Leave the valve train and accessory belts for later passes. A known issue for a separate pass: the 84 mm rear crank flange passes through the 72 mm rear end-plate bores of the block and bedplate.

## Verification

Engine checkpoint, headless Chromium with SwiftShader WebGL: 311 parts, no build or console errors, and `checkV50()` passed. With the cutaway on, the crank was turned through 720 degrees in 5 degree steps. Each piston pin centre stayed on its rod small end and each big end on its crankpin (zero offset at 0.0001 mm resolution). Cutaway screenshots render normally. The bosses sit inside the skirt and could not be seen in a close-up render. Their 1.5 mm clearance each side of the 22 mm small end was checked from the geometry numbers, not visually. Gallery images and turntable frames were not rendered again, because the changes are internal.

Exterior checkpoint:

The local WebGL test loaded 311 parts with no module errors. Measured length, body width and roof height round to 4,514 × 1,770 × 1,452 mm, excluding handles, mirrors and rails. Wheelbase is 2,640 mm. Front and rear tracks measure 1,535 and 1,531 mm. The pivot, steering and indicator tests in js/checks.js passed. All 48 turntable frames and eight detail views were rendered again.

## Remaining uncertainty

Body curves, hidden components and small trim details are reconstructed. The 17-inch Sculptor wheels with 205/50 R17 tyres are the UK SE brochure default. The particular car’s wheels and black paint code are unconfirmed. The comparison and parts CSVs record the earlier model. Keep them for reference.

## Handing over

Update this file with the latest checks, remaining work and any unfinished branch. Push each working checkpoint early. Only pushed work is available to the next session. Keep edits inside v50/ and keep personal identifiers, private photos and third-party photo archives out of the repository.
