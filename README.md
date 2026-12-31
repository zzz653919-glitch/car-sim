# Neon Sprawl: city driving simulator

A driving and distance-record simulator on one endless, seeded, straight cyberpunk street. Plain JavaScript and WebGL2.

## Run
    npm start            # then open http://localhost:3000
    npm test             # city, physics, traffic and history tests (Node 20+)
Opening index.html straight from disk does not work: browsers block ES modules on file://.

## Deploy to Vercel
Run `npx vercel` in this folder, or import the Git repository (framework "Other", no build command).

## Controls
W/S accelerate, brake · A/D steer · Space handbrake · R reverse (when stopped) · C third person / cockpit · L headlights · Esc/P pause.
V driving mode · G automatic/manual · Q/E shift · T traction control · Y ABS · U stability control · H telemetry panel · M magnetic · B boost.

## Vehicle physics
`js/physics.js` runs at 480 Hz inside the 120 Hz game step. Each wheel has its own load, slip ratio, slip angle, temperature, wear, brake temperature and road grip.

- `js/vehicle/tire.js` combined-slip tyre, load sensitivity, heat and wear
- `js/vehicle/suspension.js` springs, dampers, anti-roll bars, weight transfer
- `js/vehicle/aero.js` front/rear downforce, ground effect, drag, active wing and airbrake
- `js/vehicle/drivetrain.js` turbo engine, 6 gears, AWD with limited-slip differentials
- `js/vehicle/brakes.js` pressure, balance, disc heat, fade, ABS
- `js/vehicle/surface.js` dry, wet, heavy rain, puddles, aquaplaning
- `js/vehicle/modes.js` Road, Sport, Track and Expert parameters

It is a game-scale model, not a validated reproduction of a real car. The road is flat, tyres have no vertical flex, and on-screen body roll and pitch are drawn 1.6 times larger than computed.

## How the road works
Six lanes, one direction, no junctions. 160 m segments are built ahead and removed behind.

## Performance
Settings > Graphics quality. High: 9x9 chunks, bloom, reflections, 4x anti-aliasing.
Medium: 7x7, lighter. Low: 5x5, no reflections or bloom.

## Limits
- Models and advertisements are generated in code. There are no pedestrians.
- History lives in this browser's localStorage. Drives under 10 m are not saved.

## PBR materials
Nine material layers, each with base colour, normal, roughness, metalness and AO maps (generated in js/materials.js).
To use real textures, add `textures/<set>/{basecolor,normal,roughness,metalness,ao}.jpg` (OpenGL-style normals, equal square power-of-two size)
and list the set in `textures/manifest.json`, e.g. `["asphalt"]`. A set missing any map is rejected and the generated one stays.
