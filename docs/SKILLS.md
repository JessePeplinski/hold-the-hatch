# Project skills

**Scope**: Hold the Hatch, a co-op browser game. Three.js client, Cloudflare Worker with one Durable Object per room. Desktop and phones.

| When | Skills | What to verify |
| --- | --- | --- |
| Every session | `opengame-router` | Read the README first |
| Rules, waves, goals | `opengame-depth` | `npm test`, then `npm run balance` before and after |
| Wall, tower, turret and coil tiers | `opengame-depth`, `opengame-game-feel` | The tier tests in `test/game.test.js`, `npm run balance`, `node test/tiers.mjs` |
| Power and solar panels | `opengame-depth`, `opengame-front-end` | The power and solar tests in `test/game.test.js`, `npm run balance`, `node test/solar.mjs` |
| Job abilities | `opengame-depth`, `opengame-game-feel` | The ability tests in `test/game.test.js`, `npm run balance`, `node test/skills.mjs` |
| Wave upgrades | `opengame-depth`, `opengame-front-end` | The upgrade tests in `test/game.test.js`, `npm run balance`, `node test/upgrades.mjs`, `node test/banner.mjs` |
| Job strengths on each layer | `opengame-depth`, `opengame-front-end` | The strength tests in `test/game.test.js`, `npm run balance`, `node test/strengths.mjs` |
| Guns and reloads | `opengame-weapons`, `opengame-game-feel` | The gun and reload tests in `test/game.test.js`, `npm run balance`, `node test/guns.mjs`, `node test/reload.mjs`, `node test/muzzle.mjs` |
| People: bodies, clothes, walking | `opengame-characters`, `opengame-weapons` | `node test/walk.mjs`, `node test/looks.mjs`, `node test/lobby.mjs`, `node test/reload.mjs`, `node test/muzzle.mjs`, then look at them from the game camera |
| Maps | `opengame-maps` | The map tests in `test/game.test.js`, then screenshots from `node test/win.mjs` |
| The town | `opengame-maps` | The town tests in `test/game.test.js`, `npm run balance`, `node test/town.mjs`, `node test/edge.mjs` |
| Robots and bosses | `opengame-enemies` | `npm test`, `node test/titan.mjs`, `node test/raid.mjs` |
| Rooms and joining | `opengame-multiplayer`, `durable-objects` | `node test/browser.mjs`, `node test/lobby.mjs`, `node test/load.mjs` |
| Menus and HUD | `opengame-front-end`, `opengame-mobile` | `node test/hud.mjs`, `node test/banner.mjs`, `node test/shoot.mjs`, screenshots at desktop and phone sizes |
| Overview, first steps and pings | `opengame-front-end`, `opengame-mobile`, `opengame-multiplayer` | The ping and first steps tests in `test/game.test.js`, `node test/guide.mjs` |
| Sound | `opengame-audio` | `node test/music.mjs`, `node test/mute.mjs`, and a person listening |
| Logs and error reports | `opengame-stability`, `workers-best-practices` | The note and error report tests in `test/game.test.js`, `node test/report.mjs` |
| Proving a change | `opengame-verification` | The changed player path in a real browser |
| Finished game | `opengame-quality-bar` | Whole-game review, with gaps listed |

**Gaps**: Browser checks run in desktop Chrome with phone emulation. Nothing here covers Safari or a real phone.

**Release**: `npm run deploy` ends games in progress. Picking a skill never gives permission to push, deploy or spend.
