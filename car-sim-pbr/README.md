# Neon Sprawl: city driving simulator

An endless, seeded cyberpunk city in plain JavaScript and WebGL2. No dependencies, no build step.

## Run
    npm start            # then open http://localhost:3000
    npm test             # city, physics, traffic and history tests (Node 20+)
Opening index.html straight from disk does not work: browsers block ES modules on file://.

## Deploy to Vercel
Run `npx vercel` in this folder, or import the Git repository (framework "Other", no build command).

## Controls
W/S accelerate, brake · A/D steer · Space handbrake · R reverse (when stopped) · C third person / cockpit · L headlights · Esc/P pause.

## How the city works
- A grid of 160 m blocks, bent by a smooth warp so streets curve. Everything derives from the seed.
- Some side-street segments are removed to make T-junctions and longer blocks, never a dead end.
- Every 8th avenue one way becomes a flyover (+9 m), and the other way a tunnel (-7 m).
- One chunk per block is streamed around the car; instance buffers are pooled and reused.
- js/city.js (layout, roads), cityMesh.js (chunks), traffic.js, renderer.js, environment.js, ads.js, minimap.js.

## Performance
Settings > Graphics quality. High: 9x9 chunks, bloom, reflections, 4x anti-aliasing.
Medium: 7x7, lighter. Low: 5x5, no reflections or bloom.

## Limits
- Models, windows and advertisements are generated in code, so the look is stylised.
- Curves are gentle; the street network is grid-based. There are no pedestrians.
- History lives in this browser's localStorage. Drives under 10 m are not saved.

## PBR materials
Nine material layers, each with base colour, normal, roughness, metalness and AO maps (generated in js/materials.js).
To use real textures, add `textures/<set>/{basecolor,normal,roughness,metalness,ao}.jpg` (OpenGL-style normals, equal square power-of-two size)
and list the set in `textures/manifest.json`, e.g. `["asphalt"]`. A set missing any map is rejected and the generated one stays.
