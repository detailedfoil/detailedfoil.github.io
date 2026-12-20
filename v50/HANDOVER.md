# Current V50 handover

## Rebuilt exterior

The 2004 UK Volvo V50 2.4i SE has right-hand drive, a five-speed manual and 311 selectable parts. The current branch includes the revised door openings and hinges, front and rear glass, roof rails, side and interior pillar trims, grille and lower intakes, lamp housings, hatch, rear bumper and sculpted wheels. See research/Geometry.md for the drawings, photographic references and estimated stations. All 48 exterior frames and eight other views have been rendered again.

## Main journals and piston pins

The engine changes are in [pull request #2](https://github.com/detailedfoil/detailedfoil.github.io/pull/2) on `claude/stoic-heisenberg-3fk9zo`, based on `main` at 82b2554. Check its status before resuming. While it is open, continue from the latest commit on that branch.

Before the change, js/engine.js modelled 64 mm main journals in 64 mm housing bores, with the shells overlapping the bulkheads and caps. Pins were 22 × 66 mm in a 22.4 mm small end, with no piston bosses. W193 (engx18 and engx09, transcribed in research/Dimensions.csv) gives 65 mm journals and 21 × 57 mm pins. The workshop site itself was not reachable from the session, so the repository transcription was used.

The dimensions in `js/engine.js` use metres. The following figures are in millimetres.

- `MAIN_R` gives the six 65 mm crank journals a radius of 32.5 mm.
- `PIN_R` and `PIN_L` set each piston pin to 21 mm diameter and 57 mm length.
- The 68 mm housing bore, 65.1 mm shell bore, 21.1 mm connecting rod small-end bore and 21.1 mm pin boss bores are modelling assumptions. The 0.05 mm radial gaps let the parts move in the model. The reference table gives the nominal shaft and pin diameters only.
- Each pin boss extends 12.5 to 28.5 mm from the cylinder centreline and connects to the underside of the crown. Its outer profile is reconstructed.
- The 50 × 26 mm crankpins, 45 mm throw, 90 mm stroke, 147 mm rod centres and 83 mm bore are unchanged. The comparison and parts CSVs record the earlier model.

## In progress: piston rings

Branch `claude/stoic-heisenberg-3fk9zo`, restarted from main at 5f369b5, which already contains pull request #2 and the exterior rebuild. Findings from js/engine.js before any change:

- The three rings are open bands, each 1.6 mm wide, centred 25.5, 20.5 and 15.5 mm above the pin axis, with no grooves in the piston. W193 (engx08) gives 1.2, 1.5 and 2.0 mm.
- The ring OD is 83.1 mm, which is 0.1 mm larger than the 83.0 mm liner bore, so the rings cut into the liner.
- The piston is 82.8 mm from crown to skirt. W193 (engx06) gives skirt classes C, D and E from 82.950 to 82.980 mm, measured 12 mm above the skirt bottom. The modelled 83.000 mm bore is the bottom of class C (83.000 to 83.030 mm, engx04).
- The research has no ring radial thickness, groove depth, groove positions or land heights. Those stay reconstructed.

## Next task

Piston rings in js/engine.js. Compare the three ring grooves with the W193 ring widths in research/Dimensions.csv (1.2, 1.5 and 2.0 mm, engx08) and the 83 mm bore classes. Keep the 21 × 57 mm pins, bosses and 90 mm stroke. Check the cutaway through two revolutions. Leave the valve train and accessory belts for later passes. For a separate pass, investigate the reported overlap of the 84 mm rear crank flange with the 72 mm rear end-plate bores.

## Verification

Claude tested the engine in Chromium with SwiftShader at 5° intervals over 720°. The rod ends stayed aligned with the piston pins and crankpins. The 1.5 mm axial gap on either side of each 22 mm small end comes from the geometry. The piston skirt hides the bosses in the assembled cutaway. The fallback images still show the previous internal geometry.

ChatGPT independently loaded commit 4608f2e from this branch, matched all 100 files against GitHub and ran `checkV50()` with WebGL. All 311 parts loaded. Mesh checks confirmed the six 65 mm main journals and five 21 × 57 mm pins. At 1° intervals over two revolutions, all five pistons travelled 90 mm and the small ends remained aligned with the pin centres. Thirteen cutaway frames rendered without WebGL errors. These checks verify model geometry and motion. They do not establish real bearing or pin clearances.

## Exterior checks

The local WebGL test loaded 311 parts with no module errors. Measured length, body width and roof height round to 4,514 × 1,770 × 1,452 mm, excluding handles, mirrors and rails. Wheelbase is 2,640 mm. Front and rear tracks measure 1,535 and 1,531 mm. The pivot, steering and indicator tests in js/checks.js passed. All 48 turntable frames and eight detail views were rendered again.

## Remaining uncertainty

Body curves, hidden components and small trim details are reconstructed. The 17-inch Sculptor wheels with 205/50 R17 tyres are the UK SE brochure default. The particular car’s wheels and black paint code are unconfirmed. The comparison and parts CSVs record the earlier model. Keep them for reference.

## Handing over

Update this file with the latest checks, remaining work and any unfinished branch. Push each working checkpoint early. Only pushed work is available to the next session. Keep edits inside v50/ and keep personal identifiers, private photos and third-party photo archives out of the repository.
