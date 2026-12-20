# Body shape and evidence

The car is modelled in metres. X is positive towards the nose, Z towards the driver's side and Y upwards. The mid-plane between the axles is X = 0.

## Constraints

Use the UK launch figures in [Dimensions.csv](Dimensions.csv). In the closed, unladen model, the bumper endpoints are −2.314 m and +2.200 m. Their separation is fixed by the overall length. The relative front and rear overhangs are estimated. The nominal road tyre diameter follows from the 205/50 R17 size. Tyre compression is omitted. Wheel centres are at X = ±1.320 m. Half-track is 0.7675 m at the front and 0.7655 m at the rear. Use the UK track table where the January plan differs.

## Shape reconstruction

The [side and plan drawing](https://www.volvoclub.org.uk/tech/V50_Tech_Specs_Jan_2004.pdf#page=2), [UK side view](https://www.volvoclub.org.uk/pdf/v50/VolvoV50MY05PricesTechSpecs.pdf#page=5) and [front elevation](https://www.volvoclub.org.uk/tech/V50_tech_specs_Feb_2004.pdf#page=2) constrain the silhouette. Use the axle centres as horizontal registration points. The printed overall length and wheelbase do not have identical pixel scales in the illustrations, so preserve the printed dimensions.

The model places the centre post 214 mm behind the axle midpoint, the rear door top cut 1,037 mm behind it and the forward edge of the fixed rear glass 1,123 mm behind it. These are fitted stations. The rear door edge returns forwards over the arch. Window seals, glass and hinged panels share these boundaries. The windscreen and pillar trims follow the same curved header. The body skin outside the trim is 1,770 mm across to the nearest millimetre, excluding handles and mirrors. Roof height excludes the rails.

Vauxford’s [front](https://commons.wikimedia.org/wiki/File:2005_Volvo_V50_SE_1.8_Front.jpg) and [rear](https://commons.wikimedia.org/wiki/File:2005_Volvo_V50_SE_1.8_Rear.jpg) photographs show a UK 2005 1.8 SE. They inform common early body details, including the headlamp bowls, lower intakes, side mouldings, quarter glass, rear lamp lenses and hatch garnish. They do not establish the engine, paint, wheel options or exhaust of this car. The images remain at their source.

## Brochure profile overlay

The UK MY05 brochure side profile (page 5) is a perspective photograph. Measured at the wheel centres, its bumper-to-bumper length is about 5% short of the printed 4,514 mm, which fits a camera roughly 13 m from the near wheel plane. Compare it with a model render from a level camera at 0.8 m height, 13 m outside the left wheel plane, scaled and shifted so that the two wheel centres coincide (829 px for the 2,640 mm wheelbase in a 300 dpi crop). On that basis the centreline bonnet, glass, pillars, beltline, arches and sills agree to within about 20 mm. The headlamp top is level at about 0.73 m and its rear tip sits at x ≈ 1.63 m. Absolute heights in the brochure front elevation depend on an unknown camera height, so use it for levels and proportions only.

## Orthographic drawing overlay

The January 2004 sheet (page 2) embeds a 906 × 787 px line drawing with side and plan views. The printed 4,514 mm length spans x 22 to 763 px, the 1,770 mm width spans y 452 to 743 px, and the 1,452 mm height runs from the ground line at y 270. Render the model with an orthographic camera, map it through those dimension lines, and compare outlines or half-widths at matching stations. Ignore stations at the wheels, where the drawn black tyres hide the body line. The wheelbase in the drawing is about 1.5% off the length scale, so keep the printed dimensions. The drawing is the better reference for plan shape. The brochure photograph carries perspective, and corner fullness in plan view changes how long the car looks in it.

## Validation

Run the checks in the project README. Inspect the side elevation, rear three-quarter view, both signal phases and all open panels again after any surface changes. This is a reconstruction, with no factory surface CAD or scan of the individual car.
