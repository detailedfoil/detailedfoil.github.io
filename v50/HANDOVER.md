# Current V50 handover

## Exterior checkpoint on main

The 2004 UK Volvo V50 2.4i SE has right-hand drive, a five-speed manual and 311 selectable parts. The exterior update covers the bumpers and body sides, grille and badge, quarter glass, headlamps, tail lamps, door mirrors with working indicators and five-spoke wheels. The gallery and parts list have been refreshed. Before editing, check remote branches, recent commits and open V50 pull requests for newer work.

## Next task

Start with the five-cylinder engine in js/engine.js. Compare the main journals and piston pins with research/Model-comparison.csv and W193 in research/Workshop.csv. Check the 65 mm main journals and 21 × 57 mm pins against the B5244S4 references before changing the mating surfaces. Preserve the 90 mm stroke and 147 mm rod centres. Check the cutaway through two crank revolutions, then save a working checkpoint. Leave the rings, valve train and accessory belts for the next pass.

## Verification

The local WebGL test loaded 311 parts with no module errors. Measured length, body width and roof height round to 4,514 × 1,770 × 1,452 mm, excluding handles, mirrors and rails. Wheelbase is 2,640 mm. Front and rear tracks measure 1,535 and 1,531 mm. The pivot, steering and indicator tests in js/checks.js passed. All 48 turntable frames and eight detail views were rendered again.

## Remaining uncertainty

Body curves, hidden components and small trim details are reconstructed. The 17-inch Sculptor wheels with 205/50 R17 tyres are the UK SE brochure default. The particular car’s wheels and black paint code are unconfirmed. The comparison and parts CSVs record the earlier model. Keep them for reference.

## Handing over

Update this file with the latest checks, remaining work and any unfinished branch. Push each working checkpoint early. Only pushed work is available to the next session. Keep edits inside v50/ and keep personal identifiers, private photos and third-party photo archives out of the repository.
