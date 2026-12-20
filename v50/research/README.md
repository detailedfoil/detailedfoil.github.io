# V50 research guide

The project targets the early black UK Volvo V50 2.4i SE estate, registered in 2004, with right-hand drive and the five-speed manual. The target is an interactive, high-detail PC model. Prioritise accurate geometry, motion and interfaces. Keep the mobile fallback usable.

## Dimensions and evidence

- [Dimensions](Dimensions.csv) provides 94 reference entries. Volvo UK gives length 4,514 mm, width 1,770 excluding mirrors, height 1,452 excluding rails, wheelbase 2,640 and tracks 1,535 front and 1,531 rear. Use the printed scale values over uncalibrated illustrations. JAN p2 labels the tracks 13 mm wider than the UK table.
- [Baseline differences](Model-comparison.csv) records the first 27 dimensional comparisons before the exterior pass. [Original object bounds](Model-parts.csv) records every original selectable object. Do not treat these original values as a live test result. Bounding boxes in world coordinates include attached trim and cannot establish local thickness.
- [Sources](Sources.csv) links to the period UK brochure, January launch technical data, manuals and drawing leads. UK pp2–4 cover trim, colour and wheel options, p5 contains dimensioned views. JAN p1 covers the 2.4i and M56H ratios. JAN p2 and FEB p2 supply the plan, side and front views.
- UK SE baseline is 17 × 7 Sculptor, 205/50 R17, nominal diameter 636.8 mm. Volvo offered 16-inch alternatives. 019 Black Stone and 452 Black Sapphire metallic are both possible. Confirm the specific car before declaring any optional feature exact.
- Check the mirror indicators in E04 p192 and E05 p208. For the RHD cabin use P44, P45 and P47. The cargo opening is 685 mm high and the space between wheel housings is 959 mm.

## Mechanical references

- [Parts diagrams](Parts-diagrams.csv) links to 68 European catalogue groups. [Part numbers](Part-numbers.csv) provides 76 cross-reference candidates. Select the Europe V50, 2004, B5244S4, M56 and RHD profile if deep links reset. Verify exact option, market and chassis range. This is modelling evidence only.
- [Workshop](Workshop.csv) includes 97 chapter links. W193 contains engine geometry and W838 covers the three-shaft gearbox. These chapters are from a North American 2005 service reference. Use common parts only. E04 and E05 denote Volvo wiring books. [Harness routes](Wiring-routes.csv) and [Component codes](Electrical-locator.csv) point to the drawings.
- The strong match is the naturally aspirated B5244S4 five-cylinder with M56H transaxle and front drive. Bore 83 mm, stroke 90, rods 147 centres. The existing ratios match the launch table. Keep the 4.25 final drive. The model uses the 21 × 57 mm pin, 65 mm main journals, 32 mm tappets and 8.68 and 9.05 mm peak cam lifts. See HANDOVER.md for derived geometry and clearance assumptions. P28 lists two accessory belt paths. Confirm applicability before replacing the single modelled circuit.
- Avoid mixing in T5 turbo plumbing, AWD rear hardware, the S40 saloon body, US lights or later styling. Catalogue diagrams establish relationships. Hidden profiles and castings remain inferred. No private photos, vehicle identifiers or photo collections are included. Third-party references remain with their publishers.
