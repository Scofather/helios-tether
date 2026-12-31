# Helios Transit: design

**What:** a single page, needing nothing else, that lets anyone plan a real interplanetary mission and ride along.

**Why this and not a dashboard or calculator:** the answers can be checked. Real missions flew known dates and
passed planets at known distances, so the page can be held to them, and the tests do.

## How it works
- **Planets** follow JPL's approximate orbits (table 1, fitted to 1800-2050).
- **Paths** solve Lambert's problem with Izzo's method: given two planets and two dates, one path under one turn.
- **Assists** match the arriving and leaving speed at each planet. The turn sets how close the pass must be. If that is
  too close, the pass is held at a safe height and the rest is charged as a burn.
- **Search** tries a grid of dates, keeps the cheapest way to reach each planet on each date, then refines the best few.
  It runs in slices so the picture keeps moving.
- **Flying** follows the path around the Sun and eases into a true hyperbola near each planet.

## Checks against real missions (dates in, everything else calculated)
| Pass | Calculated, km from centre | Real |
|---|---|---|
| Voyager 2, Jupiter | 695,000 | 721,670 |
| Voyager 2, Saturn | 158,000 | 161,000 |
| Voyager 2, Uranus | 107,100 | 107,000 |
| Voyager 1, Jupiter | 338,600 | 348,890 |
| New Horizons, Jupiter | 2,335,000 | 2,300,000 |
| Mariner 10, Venus | 11,790 | 11,820 |

## Left out
Moons, burns in deep space, paths of more than one turn, atmospheres, launch from the ground, and installing as an app.
Planet surfaces, faint stars and the asteroid belt are artwork, and Help says so.
