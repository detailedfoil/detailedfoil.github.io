# Current V50 handover

## Rebuilt exterior

The 2004 UK Volvo V50 2.4i SE has right-hand drive, a five-speed manual and 311 selectable parts. The current branch includes the revised door openings and hinges, front and rear glass, roof rails, side and interior pillar trims, grille and lower intakes, lamp housings, hatch, rear bumper and sculpted wheels. See research/Geometry.md for the drawings, photographic references and estimated stations. All 48 exterior frames and eight other views have been rendered again.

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

## Next task

Exterior, plan shape of both ends. This replaces the earlier nose note: the overhangs are not too long, the ends are too square in plan. Compare against the Volvo January 2004 sheet, page 2. Its side and plan line drawings are orthographic and carry printed dimension lines: 4,514 mm across x 22 to 763 px and 1,770 mm across y 452 to 743 px in the embedded 906 × 787 image. research/Geometry.md describes the overlay.

Measured from the plan view, stroke centres, as half-widths in mm. Stations at the wheels are left out because the drawn tyres corrupt the edge trace.

| X (m) | 2.188 | 2.151 | 2.115 | 2.078 | 2.042 | 2.005 | 1.969 | 1.932 | 1.895 | 1.859 | 1.822 | 1.786 | 1.749 | 1.713 | 1.676 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Drawing | 210 | 423 | 509 | 576 | 630 | 671 | 703 | 727 | 751 | 776 | 792 | 815 | 836 | 855 | 864 |
| Model | 408 | 609 | 714 | 756 | 804 | 825 | 846 | 862 | 868 | 874 | 876 | 877 | 880 | 885 | 878 |

| X (m) | −2.296 | −2.247 | −2.198 | −2.150 | −2.101 | −2.052 | −2.003 | −1.955 | −1.906 | −1.857 | −1.808 | −1.760 | −1.711 | −1.662 | −1.613 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Drawing | 522 | 540 | 616 | 660 | 692 | 718 | 741 | 760 | 776 | 791 | 797 | 810 | 821 | 833 | 841 |
| Model | 569 | 735 | 807 | 850 | 865 | 873 | 875 | 868 | 869 | 869 | 870 | 875 | 878 | 880 | 880 |

The front fits a near-elliptical corner about 0.6 m deep (exponent about 2.1 to 2.2, against the bumper-height `S.af` of 0.34 to 0.41 m and `S.nf` of about 3). The rear has a nearly flat bumper face about ±0.52 m wide, a corner, and then a long taper of the sides (`S.wmax` near the rear and `S.xtr`, `S.ar`, `S.nr`). Do the front first as one checkpoint, then the rear. Afterwards check the lamps, bumper openings, fog lamps, plate, arches, `checkV50()`, the panel clearance list and the brochure profile overlay again. The side view already fits the drawing apart from the top of the tailgate.

Two follow-ups for a later pass. The fallback gallery in views/ still shows the earlier lamps: re-render it with a committed script so the 48 turntable framings can be repeated. The bonnet inner panel is 30 mm deep, so it now overlaps the release cable (12 mm below the skin) and the slam panel (20 mm below the skin). This is hidden while the bonnet is closed.

The mechanical queue resumes afterwards with the rear crank flange: the 84 mm flange (`cyl(crank, …, 0.042, …)` centred at z −0.258) passes through the 72 mm rear end-plate bores of the block and bedplate. After that comes the valve train: 32 mm tappets and 8.68 and 9.05 mm peak cam lift (engx13 and engx14).

## Verification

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
