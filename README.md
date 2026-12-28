# Hold the Hatch

A top-down co-op bunker defense game for 1 to 16 players, in the browser. You get two minutes to dig, farm, wire and wall. Then waves of wind-up robots come for The Hatch, and they keep getting worse. Hold through wave 10, Titan and all, and you make it to dawn. After that, endless mode runs until The Hatch falls.

![Hold the Hatch](public/og.jpg)

## Playing

The title screen asks one thing: host a game, or join one with a four-letter code. Hosting opens the lobby, where you can share the link or the code. People can join before or during a game, on a computer or a phone, with no account or download. If all 16 seats are taken, new arrivals watch and get the next free one. Helper bots fill empty seats up to a number the host picks, and make room when real people show up.

The host picks a map in the lobby, or leaves it on Surprise me. Every map has The Hatch in the middle and an abandoned town around it, laid out differently each game, plus one thing on top:

| Map | What it adds |
| --- | --- |
| Crossroads | Nothing. Just the town and its roads |
| River | A river past one side. Robots on foot can only cross at three bridges, and you can build on them |
| Ruins | Four broken buildings with wrecks inside. Everyone has to go around the walls, or knock them down for scrap |
| Second hatch | A working escape hatch out past your walls, over a small room with rich scrap around it |

The town has 10 to 16 buildings, a water tower and street lamps. You can walk into every building, and striped awnings mark the doors. The ceiling stays on while you are inside, and you see through the part around you. What you find depends on the building: food in the diner, market and houses, ammo and sometimes a gun at the police station, bandages at the clinic, and scrap in the hardware store and garage. The old ruins and the second hatch's bunker have ceilings and supplies too. Each thing can be searched once. Walls can be knocked down for scrap, robots have to go around them, and shots pass over them. Helper bots leave the town to people.

There are two layers stacked on top of each other. The surface is what you fortify. Underground is where scrap, food and power come from. Everyone starts on the surface and can move between the two, and every job has something it is best at on each.

Gates, guard towers, tesla coils and solar panels are surface builds. Garden beds, cookfires, generators, med bays, workshops and escape hatches are underground builds. Barricades, turrets and mines work on both.

| Job | Best at up top | Best at down below |
| --- | --- | --- |
| Builder | Building and repairing twice as fast | Sealing breaches twice as fast |
| Gunner | 50% more weapon damage | Every hit slows a robot in the tunnels by 40% for 1.5 seconds. Bosses shrug it off |
| Digger | Taking apart wrecks, trees and walls 2.5x faster | Digging 2.5x faster, and sealing breaches twice as fast |
| Farmer | Double food from shelves, supply drops and caches | Double harvests, and tending beds twice as fast |
| Sparky | Wiring turrets, tesla coils and solar panels 2.5x faster | Building and fixing generators 2.5x faster |
| Cook | Butchering faster, with one extra meat from each animal | Cooking twice as fast, with 50% more food from meat |
| Medic | Reviving 3x faster, and slowly healing friends nearby | A med bay heals everyone at it twice as fast while they stand there |
| Armorer | Faster reloads for everyone nearby, half as much ammo again from anything they open, and cheaper grenades | Running the ammo press twice as fast |

Each strength is listed where it matters most. Only the Gunner's slowing depends on the layer, so nobody gets weaker by switching. The words are `up` and `down` in `ROLES`, and the newer numbers are `GUNNER`, `FARMER`, `MEDIC` and `COOK`, all in `src/defs.js`.

Anyone can do any job. The role only makes you better at it. The top left shows your next task: trouble first, then something on the level you are on. Menu lists all of them, split into "Needs doing up here" and "Needs doing down below". The crew's work is shared out by job, and each player only sees their share. Every job always has something: when none of its own tasks are needed, it gets its standing duty.

| Job | Gets these tasks first | Standing duty |
| --- | --- | --- |
| Builder | Blueprints, wrecks and repairs that are not electrical or gardens, welding The Hatch | Walls, then steel, then blast walls |
| Gunner | Robots in the tunnels, supply drops | Shooting robots, extra hunting, guard towers |
| Digger | Scrap, salvage, sealing breaches | Digging for more scrap |
| Farmer | Planting, harvesting, garden blueprints and repairs, searching the town | Tending the beds |
| Sparky | Generators, sparks, turrets and coils, electrical blueprints, wrecks and repairs | More power or more turrets |
| Cook | Cookfires, hunting, and cooking meat for the crew meal | Hunting for meat, or helping in the garden |
| Medic | Anyone who is down | Healing whoever is hurt, or standing by a med bay |
| Armorer | Building and running the ammo press | More ammo, better guns, standing by the shooters in a wave |

If a job is missing from the crew, the next best one gets its tasks. Helper bots never search the town, so that goes to a person if anyone suited to it is playing. A helper Cook hunts when the crew meal is short of meat, or when there is no helper Gunner. These are only suggestions. The table lives in `src/tasks.js`.

You pick your name, job and look (hat, face, pack, color, skin and hair) in the lobby while you wait. If you join a game that has already started, you get the same screen first, with a Jump in button. Your look is only for show, everybody sees it, and your browser remembers it. Your job always sets your shirt color. In the lobby the whole crew stands together, with the helper bots that will join you.

The first time you reach the lobby, a one-minute overview plays: six cards with the live shelter behind them. They turn by themselves, or you can page through or skip them, and How to play brings them back. The lobby marks anyone still reading as "learning". If the host starts first, the overview closes and is offered again next time.

In your first game, a First steps list takes the place of your tasks: move, build, go underground, dig and ping, in the order that suits your job, with an arrow to where you need to go. It leaves when you finish or hide it, when a wave starts, or after two and a half minutes. Help can bring it back.

| Control | Keys |
| --- | --- |
| Move | WASD or arrows |
| Shoot, dig, place | Left click |
| Jump, over walls, bullets and boss slams | Space |
| Switch weapon | Number keys, mouse wheel or Z |
| Pick up a gun | Hold E beside it |
| Craft bandages and grenades | C, at The Hatch or a workshop. The Craft button shows only there |
| Reload | R. An empty gun reloads by itself |
| Speed up the ammo press | Hold E at it |
| Throw a grenade | G |
| Bandage yourself, or a friend you point at | H |
| Turn a blueprint, or a finished structure | R, with the build menu open |
| Build, repair, farm, revive | Hold E, or right click on the thing |
| Look ahead | Hold right click on anything else. Longer guns see further, and you walk slower |
| Go up or down | F beside The Hatch or an escape hatch |
| Build menu | B to open or close, right click to close, then number keys to pick, X to dismantle |
| Chat | Enter, type, Enter to send, Esc to cancel |
| Shout a preset line | T, then a number. On a phone, Talk has the shouts, pings and typed messages |
| Ping a spot for the crew | V or middle click. Hold V to pick a label. Clicking the small map works too. On a phone, Talk then Ping a spot |
| Ready up | Click the button at the top |
| Sound, music, help, crew and the invite link | Menu, under the small map, or beside it on a phone. It also says what the next wave brings |
| Leaderboard, and changing jobs between waves | Tab. On a phone, Menu then Leaderboard |
| Mute or unmute everything | M. Sound and music also have their own switches |

Phones get a thumbstick to walk and buttons for everything else. Hold Shoot to fire at the nearest robot your gun can reach, or an animal if there are none. A red ring marks the target. With nobody in reach the button dims and holds fire, to save ammo. Tap a robot to stay on that one until it dies or has been out of reach for two seconds, and tap it again to let go. Throw sends a grenade to the nearest robot too, and shows how many you have left. Work, Go down and Throw only show when they would do something.

A few things worth knowing:

- When robots get into the bunker, everybody gets an alarm, a red screen edge and an alert under the wave counter that stays until they are gone. It says how many are inside, what they are wrecking (on a wide screen) and, once you are down there, which way the nearest one is.
- Everyone starts with a loaded pistol. Better guns can't be made, only found. Each game scatters one per person, and at least four. Half are inside the closer town buildings, where the long rifles and all the heavy guns are. The rest lie around the shelter, or are buried a short dig from it, glowing through the dirt. An arrow points to the nearest one until you carry two guns.
- Helper bots leave guns alone before the first wave. After that they take what has been lying near the shelter for 30 seconds, but nothing from inside the town.
- You can carry two guns: one in your hand and one on your back, where everybody can see it. A new gun goes in your hand and the old one on your back. Once you have two, pressing E by a gun on the ground swaps it with the one in your hand. Guns nobody wants stay on the ground, glowing, for anyone to take.
- There are eleven better guns. Six are basic: rifle, shotgun, buzzgun, long rifle, revolver and nail gun. Five are heavy: flamethrower, rocket tube, machine gun, grenade launcher and Tesla gun. The newer five each do something of their own:

| Gun | Shots | What it does |
| --- | --- | --- |
| Revolver | 6 | Slow and hard. Each shot goes through two robots |
| Nail gun | 30 | Every hit slows a robot by 40% for 1.2 seconds. Bosses shrug it off |
| Machine gun | 100 | Fires for 11 seconds without stopping, but you walk 15% slower with it in your hands |
| Grenade launcher | 6 | Lobs small blasts where you aim |
| Tesla gun | 24 | Lightning that jumps between up to four robots close together and ignores shields |

- Every gun reloads from one shared pool of ammo, the pistol included. The crew starts with 25 each. An ammo press (30 scrap, underground) turns 4 scrap into 30 ammo every 8 seconds by itself, or about five times faster while someone works it. By itself it stops at 50 a person and leaves the last 40 scrap alone. Caches and supply drops hold some too. Working the press fills the pool up to 100 a person. Shots cost 1 each, except shotgun, revolver and Tesla gun 2, long rifle 3, grenade launcher 4 and rockets 10. With no ammo at all, you can only hit things by hand. A helper bot works the press when the crew runs low. Helper bots fill the Armorer job last, so the default crew of six has one only if somebody picks it.
- Hold E on a rock, dead tree or wreck outside to take it apart for scrap. The dismantle tool works on them too: hold the click.
- Every supply drop has guns in it, one for every four people. Heavy guns get more likely as the waves go by. Wrecks, old-world caches and ammo lockers sometimes hide a gun too. Whoever opens it keeps one if they have a hand free, and the rest land on the ground. Whatever helper bots find is left for people. Bosses give everyone a gun.
- Wrecked defenses leave a frame. Hold E on it to rebuild at half price.
- Turrets, tesla coils, med bays and workshops only work with power, from generators or solar panels. Each generator makes 8. If there isn't enough, the newest devices switch off and show a red bolt. Generators spark and make nothing until somebody fixes them by hand.
- A solar panel (25 scrap) makes 4 power by day, which is any time there is no wave on, and charges its own battery in 35 seconds. At night the battery covers only what the generators can't, and a full one lasts 60 seconds with all 4 in use. Then it is flat until morning. Four lights on the front show the charge. Panels never spark, but they go on the surface, under open sky, where robots can wreck them. Helper bots leave them to people, and don't count on them when they add turrets. The numbers are in `SOLAR` in `src/defs.js`.
- Robots first dig into your tunnels on wave 2, from the side the wave attacks. From wave 4 drillers open more breaches. An open breach lets other robots in, so seal it.
- A garden harvest is 6 food, or 12 for a Farmer, the same as a deer. Beds grow by themselves and faster if you tend them.
- After each wave the crew votes on an upgrade and a supply drop lands outside the walls. Your tasks and messages step aside until you have voted. Helper bots leave the vote to people. Menu lists what you have picked so far.
- Five upgrades change how the crew plays. Each can be taken once, and every vote has at least one until they run out:

| Upgrade | What it does |
| --- | --- |
| Live wire | Steel and blast walls within 6 tiles of a powered coil shock robots that hit them, and those crowding behind. Each shock is as strong as that coil's own, up to 2.5 times a second from one wall |
| Tunnel rats | Everyone hits 60% harder underground, but a fifth of every wave, up to 14 robots, digs in through a breach. Seal it and the rest walk |
| Scrap rounds | With no ammo left, guns load scrap and those shots hit 40% harder. One scrap is 3 ammo, and the last 40 scrap is never touched |
| Last stand | Turrets and coils fire faster the more The Hatch is hurt, up to nearly twice as fast |
| Pop-up mines | Mines come back by themselves 25 seconds after they go off |

- The other five are plain bonuses you can take up to three times: turret damage, defense health, generator power, scrap, and a quick weld for The Hatch. All of them are `UPGRADES` in `src/defs.js`, with the numbers for the five above in `PLAN`.
- Rabbits, deer and boar roam outside. Shoot one, butcher it, and walk up to The Hatch or an escape hatch to hand the meat over. The crew below cooks it at a cookfire. Cooking one meat for every two people (at least two) makes a crew meal: 20% more weapon damage and 15% less damage taken for the next wave. Garden food can't do that. Boars fight back.
- Walls, guard towers, turrets and tesla coils come in three tiers. Hold E beside a finished one to buy its next tier, or use its build tool on it, which also works by dragging across several. The old one keeps standing, or shooting, while you work. In a wave you have to point at it. Taking one down gives back half of everything spent on it, and rebuilding a wrecked one costs half.

| Tier | Wall | Scrap | Health | Turret | Scrap | Damage a second | Reach, front and sides | Health |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Barricade | 6 | 150 | Turret | 45 | 14 | 8.5 and 5.5 tiles | 170 |
| 2 | Steel wall | +18 | 460 | Twin turret | +70 | 21 | 9 and 6 tiles | 240 |
| 3 | Blast wall | +45 | 1100 | Heavy turret | +120 | 31 | 10 and 7 tiles | 340 |

| Tier | Coil | Scrap | Damage a second, each | Robots hit at once | Reach | Health |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Tesla coil | 95 | 16 | 4 | 5.2 tiles | 200 |
| 2 | Chain coil | +100 | 21 | 5 | 5.6 tiles | 280 |
| 3 | Thunder coil | +140 | 27 | 6 | 6 tiles | 380 |

| Tier | Tower | Scrap | Your reach | Your damage | Damage you take | Health |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Guard tower | 30 | +60% | +60% | half | 320 |
| 2 | Steel tower | +50 | +70% | +80% | 40% | 560 |
| 3 | Fortress tower | +90 | +80% | +100% | 30% | 950 |

- Every turret tier uses 2 power, and every coil tier 4. The numbers are in `BUILD` in `src/defs.js`: anything with a `from` is an upgrade.
- Turrets and tesla coils can sit on top of walls and towers, where they reach further. A turret sees furthest the way it faces.
- Every wave brings more robots than the last, with more health and up to 35% more speed, and new kinds keep arriving until wave 7. Crews of one or two get a gentler rise in numbers. After the win, wave 11 brings about as many robots as wave 8 did, and it builds back up from there. A swarm is at most about 1.3 times as many robots as the wave would have had. The curve is `RAMP` in `src/defs.js`.
- Food is for the whole crew, not for healing yourself. Everyone eats 2 when a wave starts, and the counter shows what you have against what they need. Save up enough extra and everyone is well fed: +25 health until the wave ends. One or two people need double. Bigger crews need four meals each for wave 1 and two more every wave. A well-fed crew eats all of that but one plain meal, so the bonus never leaves them hungry. If there is too little, everyone is slower and stops healing by themselves.
- Bandages are the way to heal in a fight. Everyone gets 2 after each wave and can carry 6. Med bays and Medics heal too.
- Flying robots go straight over walls and gates and ignore them, heading for people, The Hatch and whatever is behind the walls. Only shooting stops them.
- Every third wave brings a mini boss: The Watcher, The Colossus, The Scrapworm, then The Tin Queen. Beating one gives everyone a new weapon and 10 more health. After wave 15 they come in pairs.
- Every fifth wave brings a Titan, three times the size of a boss you have already met: the Titan Watcher at wave 5, Colossus at 10, Scrapworm at 15 and Tin Queen at 20, then around again. It hits harder, attacks a wider area, and every time it loses a quarter of its health it roars, sheds scrap and calls in more robots. You get 30 extra seconds to prepare, and fewer small robots come with it. Beating one gives everyone a new weapon, 20 more health and a full set of bandages, and repairs The Hatch by a quarter. At wave 15 one mini boss comes along. The numbers are in `TITAN` in `src/defs.js`.
- Every job has one ability on Q, or its button by the guns on a phone. It costs nothing but takes a while to come back:

| Job | Ability | Wait | What it does |
| --- | --- | --- | --- |
| Builder | Toolbox | 45s, or 20s for one thing | On the ground: mends everything within 4 tiles by 40% over 10 seconds, but The Hatch by only 5%. On one damaged thing: 50% at once |
| Gunner | Ammo drum | 45s | Double fire rate for 6 seconds, with no ammo or reloads. For you, or for a friend you click |
| Digger | Dynamite | 40s | Thrown up to 6 tiles. Hurts and stuns robots. Underground it also fills the tunnel back in |
| Farmer | Seed bag | 40s | Thrown up to 7 tiles. Grows thorns that slow and cut robots on foot for 9 seconds |
| Sparky | Battery | 45s | The turret or coil nearest your cursor fires 2.5x faster for 10 seconds. It needs no power and ignores jammers. From below it reaches one up top |
| Medic | Med bag | 50s, or 20s for one friend | On the ground: heals everyone near it and gets downed friends up, for 30 seconds or until it runs out. On a friend: 70 health at once, or back on their feet |
| Armorer | Ammo crate | 50s, or 20s for one friend | On the ground: guns hit 25% harder for anyone near it, for 30 seconds. On a friend: the same for 15 seconds, wherever they go. It adds no ammo |
| Cook | Stew pot | 60s, or 20s for one friend | On the ground for 30 seconds: one bowl for each person who comes by, which heals 40 and halves damage for 8 seconds. On a friend: the same bowl |

- Q takes the item out and the gun goes on your back, then a click uses it: on a friend or a damaged thing, on the ground to set it down, or where you want it thrown. A ring and a line of text show what the click will do. On a phone, tap the spot, or press Use (the Shoot button) to let the game pick: the nearest robot for things you throw, otherwise the friend or thing nearby that needs it, or the ground in front of you. You can't shoot meanwhile. Q again, switching weapon or doing any other work puts it away at no cost. A click that would do nothing costs nothing. A bar over anything set down shows how much is left. Two crates don't add up.
- Stuns and thorns don't slow bosses down, though both still hurt them. Switching jobs doesn't skip the wait. Helper bots use their abilities too.
- Clearing wave 10 wins, as long as its Titan is down. The game waits while the host picks endless mode or a new shelter. The number is `WIN_WAVE` in `src/defs.js`.
- Your best results are kept in your own browser, one for each size of crew, counting real people only. You have to be there from the start for a game to count. Share result on the end screen makes a picture: phones open the share sheet, computers copy it.
- Some waves come with fog, acid rain, a power storm or a swarm.

## Development

Needs Node 24 and Wrangler 4.

```
npm install
npm run dev        # http://localhost:8787
npm test           # rules, rooms and state sync
npm run balance    # bots play full games and report how far they get
```

With the server running, `node test/browser.mjs` plays through a room in two real Chrome windows, and `node test/load.mjs` fills a room with 16 connections. `node test/hud.mjs` checks the gear row and build menu on desktop and three phone shapes, and needs no server. `node test/tiers.mjs` takes a wall, a turret, a tesla coil and a guard tower through all three tiers on desktop and two phones, and needs no server. `node test/solar.mjs` builds a solar panel and follows it through a day and a night, the same way. `node test/slash.mjs` checks invite links with and without a trailing slash, and `node test/hatch.mjs` checks that F works the moment you reach The Hatch. `node test/looks.mjs` checks the title screen and customizer at seven screen sizes, and `node test/lobby.mjs` checks the crew lineup from 1 to 16 people that look changes reach everyone, and that people who join mid-game get set up first. `node test/banner.mjs` checks that the big words at each wave and break stay off the panels and buttons on six screen shapes, and that phones can vote without a button in the way, also with no server. `node test/shoot.mjs` holds the Shoot button on four phone shapes and checks who gets hit, also with no server. `node test/win.mjs` checks the maps, winning, endless mode, records and the share picture. It needs `npm run build` but no server, because it runs the real room code itself. `node test/skills.mjs` does the same for every job's ability, and `node test/strengths.mjs` for what each job is best at on each layer. `node test/upgrades.mjs` votes for each upgrade that changes how you play and watches them work, also with no server. `node test/reload.mjs` watches every gun reload from both sides, the person doing it and a friend, also with no server. Add gun names or `left` to narrow it down. `node test/muzzle.mjs` checks that every flash and puff of smoke starts at the end of the barrel, the same way. `node test/walk.mjs` measures how people walk, steps a second and how much planted feet slide, for you and a friend, and saves strips of frames, the same way. `node test/guns.mjs` takes a close-up of every gun and fires the newer five at robots, also with no server. `node test/edge.mjs` checks the edges of the map the same way. `node test/town.mjs` walks through the town on desktop and a phone, also with no server. `node test/report.mjs` breaks the page on purpose and checks what gets reported, also with no server. `node test/guide.mjs` plays as a newcomer through the overview, first steps and pings on desktop and three phone shapes, also with no server. Every other check starts as somebody who has seen them, through `test/chrome.mjs`. The others accept a URL to test a deployment. `node test/og.mjs` regenerates the share image.

`npm run deploy` publishes to Cloudflare. The game is also served at https://games.peptech.dev/hold-the-hatch/, where the `peptech-games` Worker strips the prefix and forwards to this one. Keep asset and API URLs relative to the base path so both addresses work.

### What gets logged

The Worker writes these to its log, in the Cloudflare dashboard under Observability. Filter on `note`. Cloudflare keeps them for 7 days at most, so save anything you want for longer.

| `note` | When | What is in it |
| --- | --- | --- |
| `game` | A game ends. `how` is `fell`, `won` (reached dawn, and a second line follows if they play on and lose) or `left` (everybody disconnected mid-game, noted once a wave) | Map, wave, people, helpers, jobs, minutes, stock, and `killer` and `foes`: what hurt The Hatch most since the last wave began |
| `oops` | Something broke in a browser. `kind` is `error`, `promise`, `graphics` (lost WebGL), `vanished` (the page died mid-game, which is how phones run out of memory) or `lost` (gave up reconnecting) | Message, stack, build, browser and device, screen, map and wave |
| `tick` | The game loop threw. Each different message once a room | Message, stack, map and wave |

`run` is the game's seed, and is the same on every line about one game. A game cut off by a deploy leaves no line. The lines hold no names, shelter codes or chat. `src/notes.js` decides what goes in, and `src/client/report.js` sends browser errors, five a page at most. `build` is the commit, with a + if there were changes on top.

### How it fits together

- `src/sim.js` holds all the rules. It runs on the server, behind the title screen, and in tests.
- Abilities are `SKILLS` (names, waits, text) and `SKILL` (numbers) in `src/defs.js`, and one `skill_<job>` method each in `src/sim.js`. Jobs with a `hold` there take an item out instead, and `useKit` in `src/sim.js` decides who gets it. `useSkill` in `src/bots.js` decides when a helper bot presses Q.
- People are drawn from parts in `src/client/models.js`, put together by `dress`, `bend` and `legs` in `src/client/render.js`. Elbows and knees are worked out from where the hands and feet need to be, and `stride` moves the feet on by the ground each person is really drawn covering, so they keep pace with it at any speed. Job and look colors are dulled by `worn`.
- `src/client/grips.js` says how each gun is held and where its barrel ends. Holding, firing and reloading all read it.
- `src/client/sight.js` works out how far right click looks ahead with each gun. `look` in `src/defs.js` sets the numbers, and `node test/sight.mjs` checks it.
- `src/client/reload.js` has each gun's reload, step by step: hands, moving parts, dropped magazines and sounds. The server sends everybody's progress, so the whole crew sees the same one. The pieces that move are separate models in `src/client/models.js`.
- The maps are `MAPS` in `src/defs.js`, built by `addRiver`, `addRuins` and `addOutpost` in `src/sim.js`. They never touch the ground within 7 tiles of The Hatch.
- `src/town.js` lays out the town from the seed, with its own dice, so the ground by The Hatch never changes. `src/client/town.js` draws its floors and roofs.
- `src/client/guide.js` has the words and targets for the overview and first steps. `src/client/main.js` runs them.
- Pings are `PINGS` in `src/defs.js`. The room passes them on without touching the rules, and helper bots ignore them.
- `src/client/records.js` keeps the records and `src/client/card.js` draws the share picture.
- `src/bosses.js` holds the flying and burrowing bosses.
- `src/room.js` handles seats, hosting, kicking and helper bots. `src/worker.js` wraps it in one Durable Object per room.
- The server steps 20 times a second and sends changes 10 times a second. Your own movement is predicted in the browser and checked by the server.
- `src/client/` draws everything with Three.js, with every model built from code, and synthesises most of the audio. The weapons, explosion, boss roar, hatch and siren are short ElevenLabs clips in `public/sfx/`, with the synth versions as a fallback. The music is one 54-second Suno loop in `public/music/` that plays the whole time, and `node test/music.mjs` checks that it joins up.

Games live in memory. Deploying a new version ends games in progress.
