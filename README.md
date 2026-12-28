# Long Road: driving simulator

A 3D driving simulator in plain JavaScript and WebGL2. No dependencies, no build step.

## Run
    npm start            # then open http://localhost:3000
    npm test             # physics, traffic and history tests (Node 20+)
Opening index.html straight from disk does not work: browsers block ES modules on file://.

## Deploy to Vercel
Either run `npx vercel` in this folder, or push it to a Git repository and import it in Vercel
(framework preset "Other", no build command).

## Controls
W / Up accelerate · S / Down brake · A, D / arrows steer · Space handbrake · C camera · L headlights · Esc / P pause.
On touch screens, on-screen pedals and steering buttons appear.

## Layout
- js/physics.js: engine, 6-speed automatic, drag, brakes, steering, suspension, distance
- js/traffic.js: car following (Intelligent Driver Model), lane changes, contact
- js/renderer.js: WebGL2 lighting, shadows, reflections, fog, headlights
- js/models.js, world.js, geometry.js: procedural vehicles and endless road
- js/dashboard.js: instrument cluster
- js/storage.js, ui.js: history, statistics, settings, garage

## Notes and limits
- History is stored in this browser's localStorage. Drives under 10 m are not saved.
- A drive interrupted by a refresh or closed tab is saved on the next visit.
- "Steering assist" (Settings) eases the car along road curves when you are not steering.
- Models and textures are generated in code, so the look is clean rather than photorealistic.
- There is no reverse gear. Fuel and engine temperature are visual simulations.
