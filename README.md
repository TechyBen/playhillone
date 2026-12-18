# playhillone

A small skateboarding game with a PS1 look. A boy on a skateboard stands at the top of a steep seaside street. Terracotta-roofed houses line both sides, and at the bottom a long wooden pier runs out into a teal sea. Roll down and stop on the pier as close to the end as you dare, without going in.

It's static files with no build: Three.js from a CDN via an import map, with low-res rendering and vertex snapping. The seeded randomness (`src/core/rng.js`) is shared with [playtreeone](https://github.com/TechyBen/playtreeone) and [playplanetone](https://github.com/TechyBen/playplanetone).

## Run

```bash
python -m http.server 8207 --directory .
```

Then open http://localhost:8207/.

## Play

- **← →** steer. Skateboards don't steer themselves straight, so carving across the slope trades speed for width.
- **↓** drags your shoe to brake. The sole wears down (about 8 seconds of braking), and on the steepest part of the hill it can't hold you.
- **↑** tucks for speed.
- **R** restarts. **New pebbles** reseeds the hazards.

Pebbles stop the wheels above about 20 km/h, and the drain grates in the left gutter catch a wheel above about 15 km/h. Hitting the kerb or fence side-on throws you. At the bottom, the railing has one gap onto the pier. The pier rails scrape you back on, but the end is open. Your best stop (metres from the end) is kept in the browser.

On touch screens, buttons for steering, tucking and braking appear in the corners.

## Files

- `src/world.js`: the hill profile, street, houses, poles and wires, pier, sea, pebbles, drains and gulls
- `src/kid.js`: the skater, built from boxes, and his poses (tuck, brake, lean, wobble)
- `src/main.js`: riding physics, bails and splashes, camera, HUD and input
