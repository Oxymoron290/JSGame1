# JSGame1

This is a test of [threeJS](https://threejs.org/) and [socketJS](https://socket.io/) to create a 3D multiplayer game in the browser.

also investigate dat.gui and stats.js

## Run and create scenes

Install Node.js, then run `npm install` and `npm start`. Open
http://localhost:3000 for the game or http://localhost:3000/editor.html for
the scene editor.

The game shows loading progress while it prepares scene objects, collision
geometry, textures, and the sky. Play becomes available after loading finishes;
if a resource fails, use **Retry loading** to try again.

Press **F3** on the game page to toggle diagnostics: world-space X/Y/Z camera
coordinates (Y is the eye position), facing direction in degrees, FPS averaged over half a second, draw calls,
and submitted triangles.
The overlay starts hidden and works while playing or paused. Unmodified F3
suppresses the browser's Find action on this page; OS or browser-reserved
shortcuts may still take precedence. Additional diagnostics can be registered
with `DebugOverlay.addMetric(label, read)`.

A top-center compass scrolls with your facing direction while playing, with
5-degree tick marks, 15-degree labels, and cardinal/intercardinal directions.
The fixed center pointer shows your heading: north is -Z (0 degrees), east +X
(90), south +Z (180), and west -X (270). Looking up or down does not change it.
Exit icons below the ticks point toward the current scene's gates and named
spawn/arrival points, updating as you walk. They use the bundled white exit icon
and refresh when changing scenes.

Search for a model, select it, and drag the **Drag into scene** button onto the
ground grid. Drag the preview to orbit it and use the mouse wheel to zoom.
For OBJ models, leave the material field blank to use the model's referenced
MTL, choose another MTL, or enter `-` for no material. The editor supports
OBJ, FBX, glTF/GLB, Collada, STL, and 3DS exports; Blender source files must
first be exported.

In the scene, use WASD to move the camera, drag the background to orbit, and
scroll to zoom. Select an object to use the move, rotate, and scale gizmos or
edit its numeric properties. Grid snapping affects object placement and the
move gizmo. Rotation fields use degrees; the saved JSON uses radians, matching
the game.

Shift-click objects to add or remove them from the selection, or use
**Ctrl/Cmd+A** to select all. Selected models are outlined, with the last
selected model highlighted in blue. Multi-selections move, rotate, and scale
together using the gizmo or property fields. Group rotation and scale are
relative to the selection; scale factors affect each model's scale and the
spacing between models.

Use **Copy/Paste** or **Ctrl/Cmd+C/V** to duplicate selected objects. Each paste
offsets the copies by another grid step in X and Z and selects the new copies.
The editor clipboard is kept in the current tab until it is reloaded.
**Delete selected** removes the entire selection. Text-field shortcuts still
copy and paste text normally.

Use **Undo** / **Redo**, **Ctrl/Cmd+Z**, **Ctrl+Y**, or **Ctrl/Cmd+Shift+Z**
for object placement, deletion, paste, renaming, and transforms (including
multi-selection). History holds up to 100 edits and resets when a scene opens.
Skybox and lighting changes are not included. Text fields retain their native
undo shortcuts.

Use **Transform pivot** to position the move, rotate, and scale handles at the
model's original origin or its bounding-box center. Position fields show and
edit the chosen pivot's coordinates; rotation and scale also use that pivot.
Dropping models and grid snapping also place the chosen pivot. Switching pivots
does not move the model. Saved JSON always uses the original model origin so
scenes remain compatible with the game.
For multiple objects, origin mode uses the last selected model's origin and
center mode uses the combined selection's bounding box.

**Save JSON** downloads a scene file; **Open JSON** reopens saved scenes or
existing scene files. The editor loads each mesh/material combination once and
reuses it for repeated placements, drops, and pastes. Geometry and textures are
shared safely; transforms, materials, and character skeletons remain independent.
Scene opens use bounded, time-sliced preparation and wait for textures and the
sky before replacing the current scene. Failed opens retain the previous scene
and history. The viewport retains its previous frame during a scene open rather
than repeatedly rendering the old scene while preparing the replacement.
Previews remain separate from the scene cache.
To use a saved scene in the game, place it under
`public/entities` and call `loadObjFromJSON` with its relative path in
`public/game.js`.

Only one `loadObjFromJSON` call should be active: each call replaces the entire
level. Its second argument is a named arrival, not a position/rotation/scale offset.
The gallery scene is `entities/FertileSoil/modular_gallery.json`, which
combines four modular asset collections: village at X=550, Z=0; temple at
X=0, Z=550; terrain at the origin; and desert at X=550, Z=550. Run
`npm run generate:modular-gallery` after editing the individual
`modular_village.json`, `modular_temple.json`, `modular_terrain.json`, or
`modular_desert.json` files.
Run `npm run generate:modular-desert` to rebuild the desert catalog from every
OBJ in `public/assets/FertileSoil/modular_desert` and refresh the gallery.
This overwrites the desert catalog's layout: alphabetical models on a 30-unit
grid at scale 5, matching the other collections.
Each individual collection also loads independently in the game or editor.
The modular scenes enable `"modelLabels": true`: camera-facing nameplates hover
above each model's actual bounds in both the game and editor. They display the
mesh filename without its extension, wrap long names, and never affect collision
or selection. Labels follow edited transforms and are preserved as a scene
setting, not extra model placements. Other scenes have no labels unless opted in.
All use the scene document format `{ "skybox": ..., "lighting": ..., "objects": [...] }`.
If collections define gates or arrivals, the gallery translates them with the
placements and prefixes their IDs/names with the collection name (for example,
`village: entrance`). Gate destinations are unchanged. Terrain's `start` arrival,
if present, also becomes the gallery's default start.

### Forest countryside

The forest scene starts in `public/entities/countryside_forest.json`, outside the near
cave facing an approximately 8,000-unit winding trail. Twelve connected clearings
alternate between dense cedar/oak/pine forest and the stream bank. The stream
loosely follows the trail; across it, native rock cliffs and large mountain
masses enclose the valley. Three waterfalls feed tributaries into the stream,
and rocky rapids break up its flow. Scattered smaller trees shade the riverside,
much more sparsely than the dense forest opposite. A timber-framed sawmill
connects to the turning waterwheel beside the sixth clearing, with supported
flumes, stacked timber, crates, a fenced yard, and a covered stable with hay
and a cart. A property-shaped dirt clearing connects the yard to the trail.
The shorter stable canopy has fitted corner posts; the wheel stands clear of
the facade on an extended drive axle. The yard gate, mill doorway, and stable
entrance remain walkable.

The stream sits 4-10 world units below the trail in a continuous, gently sloping
channel, with rolling ground beneath the forest. Water has moving surface ripples.
Sea ambience fades in as you approach water and fades out as you leave, using the
SFX volume setting independently of music.
Accessible banks descend to a shallow supporting bed rather than solid water
planes; there is no swimming mechanic. The mill stands on a stone-supported bank
platform, with its wheel and waterfall tributaries meeting the lower water.
Native terrain encloses the world, and the walking route and clearing approaches remain open.
Both endpoint caves are recessed into mountain walls with repaired native mouth
surfaces visible from either direction.

Walk into the far cave to travel to the desert's cave. Walking deeper into the
desert cave returns to the forest's far cave approach, facing down the forest
trail. Safe named arrivals prevent immediate bounce-back. The near forest cave
has a `futureCave` arrival but no active destination, reserved for a future
connection. Travel preserves the existing loading/retry and daylight behavior.

Run `npm run generate:countryside-forest` to deterministically regenerate the
forest scene and its derived ground, banks, trail, stream, and cave closures.
Modular terrain/village source assets and materials remain unchanged; the mill
axle length and stable canopy height are fitted to the installation. Scene
objects may declare `motion: { type: "flow", speed: -0.07 }` or
`motion: { type: "spin", axis: "x", speed: -0.35 }` (radians per second).
`collision: false` excludes visual water and the moving wheel from static
collision. Motion objects are not frozen into static batches; the editor
preserves these fields through loading, saving, and copy/paste.

### Basgiath War College

The current startup scene is the Scribe Quadrant. Choose **Explore Basgiath**
from the start/pause controls to enter the college exterior. Five connected
scenes use the existing modular assets:

- **Exterior:** the main fortress, river gorge, narrow parapet, and Riders Citadel.
- **Interior:** the Dragon Rotunda, gathering hall, academic rooms, and dormitories.
- **Scribe Quadrant:** underground archives, reading spaces, shelving, and workrooms.
- **Threshing fields:** marked trails through a wooded dragon valley with a tarn, rocky perch, and scorched clearing, separate from the Flight Field.
- **Gauntlet:** a marked cliffside practice route with an optional pillar slalom and a railed Flight Field overlook.

The primary layout references are `map.webp`, `map2.webp`, and `map3.webp` from
`D:\dev\Basgiath`. These maps are schematic and differ in orientation; the first
map supplies the shared geographic reference. Exact room layouts, scene
connections, and obstacle dimensions are playable interpretations, not surveyed
or officially canonical plans.

Run `npm run generate:basgiath` to rebuild all five
`public/entities/basgiath_*.json` scenes deterministically. The Scribe Quadrant,
Threshing Fields, and Gauntlet use four times their authored width and length
(16 times the ground area). The college exterior and interior use their authored
dimensions so the buildings, courtyards, and furnishings keep their proportions.
Elevations and player movement are unchanged so stairs, ramps, and obstacles
remain traversable. Gates between the
college areas use named arrivals, and the exterior includes a return to the
forest. Individual scene JSON files can also be opened in the scene editor.
Each area has at least one usable door. Aim at a leaf and press **E** to
open or close it. The forest sawmill also has a working door.

Basgiath uses longer-range fog so the gorge and surrounding ridges remain
visible. The enclosed college rooms and Archives use fixed indoor lighting,
independent of the outdoor day/night cycle, and have quieter sound beds. The
exterior and Threshing Fields blend outdoor day and night ambience, with river
and stream sounds near water. The Gauntlet has a low rocky ambience.

The Gauntlet's switchbacks retain
the expanded footprint, while its obstacle assemblies keep their authored
proportions. The other obstacle stations are static; there is no timer or
rope physics.
Choose **Explore Basgiath** again to return to the safe parapet approach after
falling into the gorge.

Supplementary setting references:
[college map](https://thebookfeed.com/map-basgiath/),
[parapet](https://thebookfeed.com/fourth-wing-guide/the-parapet/),
[Riders Quadrant](https://www.empyreanriders.com/articles/riders-quadrant/),
[Archives](https://thebookfeed.com/fourth-wing-guide/the-archives/),
[Threshing](https://www.empyreanriders.com/articles/threshing/), and
[Gauntlet](https://thebookfeed.com/fourth-wing-guide/the-gauntlet/).
Descriptions and scene arrangements are original adaptations rather than
reproductions of passages from the novels.

### Desert countryside

The desert countryside scene is `public/entities/countryside_desert.json`: approximately
8,000 world units of winding desert trail, 18-28 units wide, through sandy
valleys, scrub, dry grass, layered escarpments, cliffs, and mountain ranges. There are no
saguaros. The trail starts at the player spawn and ends at an open city entrance,
with turning space before its drawbridge for the patrolling NPC.
The former trail-edge boulder rows are replaced with the modular desert pack's
sandy foothills, sandstone shelves, tall cliff sections, and distant peaks.
Wider valleys alternate with sandstone and terracotta canyon stretches.
Terrain guides travel while keeping the route and clearing approaches open.
Twelve flat side clearings, 48-70 units across, have open connecting
spurs for future campsites, traveling merchants, or bandit encounters.
The first contains a decorative raven hovering at eye level; the others remain
empty. They contain no encounter logic or furnishings.

Continuous sandstone terrain encloses the playable countryside before the ground
ends. The sides and far border retain 224-unit cliffs; behind spawn, overlapping
original `Mountain_1` through `Mountain_4` models replace the repeated upper cliff
tiers. Varied, overlapping mountain foothills hide their solid native wall
foundation without a continuous line of projecting ledges.
The border uses real terrain, not invisible barriers or position clamping.
Other climbable scenery stays at least 56 units inside it; the trail, clearings,
and town entrance stay open.

Behind the original spawn, the arched cave entrance sits 56 units back into that
spawn-side cliff foundation. Layered mountain masses overlap the tiled facade
beside and above the entrance, with their upper bases buried in supporting peaks.
The mountain overhead covers the cave arch without obstructing its passage.
Native downward-facing floor tiles close its otherwise open base. The cave
ledges retain their original outward orientation, with precisely fitted back,
side, and bottom caps so the mouth is solid from both directions. Its extended
approach connects to the spawn clearing, and recessed timber supports lead into a
walkable vaulted interior ending at a rounded back wall before the ground ends.
The named `fromCave` arrival sits outside the mouth and faces
back down the trail. A gate deeper inside connects to the far forest cave.
The desert's own initial player spawn and NPC patrol are unchanged.

Run `npm run generate:countryside-desert` to regenerate just the desert scene
and its derived assets deterministically. This overwrites
`public/entities/countryside_desert.json` and the generated models/materials
under `public/assets/generated/countryside-desert`, not the town. Its 14,500
placements reuse 123 models, including the raven, city entrance, and short curved trail chunks; shrubs,
grass, terrain formations, and ground share models. Shrubs and grasses derive
from the bundled CC0 Kenney Nature Kit; terrain and the complete cave reuse
`public/assets/FertileSoil/modular_desert`. The trail and deadwood are generated.
Terrain is assembled on each formation's shared grid at one uniform scale:
matching sides meet rounded corners and plateau floors, while flush-crest
transition tiles connect gentle and sharp slopes. Native pivots and measured
edge profiles determine the joins, rather than independently fitted bounds.
The enclosing cliffs use compatible 14-, 28-, and 56-unit native wall panels,
with shared 14-unit corners and rock bands. The rear mountains retain their
original proportions, and the upper side-wall returns end inside the corner peaks.
The cave uses matching entrance, crown, floor, wall, vault, and return-corner
pieces. No generated terrain backings or cave lining are used, and original
pack assets are unchanged. The entrance base uses a winding-corrected copy of
the native OBJ: only face order and normals are reversed, preserving its vertices,
UVs, and mating profiles so the floor remains visible while walking out.
The four mouth ledges use a closed copy of the original native model: its exterior
faces and vertices are unchanged, while matching caps fill the missing surfaces.
The rounded and flat lower mouth pieces also have fitted rear, side, and bottom
caps, closing the gaps beside the doorway when viewed from inside the cave.
Their original exterior faces, floor winding, UVs, and mating profiles are retained.
The arch-side pieces are also closed up to the roof, filling the transition gaps
above those lower sides and beside the rounded opening.
There is no global double-sided rendering change or oversized underside patch.
Seam tests cover the full length of mating edges,
including rotated/scaled formations, every border corner, and the source
entrance's small boolean-cut export tolerance. Tests also check mountain coverage
over the cave arch and support beneath the stacked peaks. Player-collision
tests push against every border tile seam and corner, try the mountain approaches,
walk the cave and trail, and preserve the existing town crossing.
The desert uses the existing 240-second day/night cycle with stars and moon,
starting at sunrise on first play. Open the JSON in the editor to inspect
or edit it. Named `Desert clearing 01` through `Desert clearing 12` ground and
approach objects identify the reserved encounter spaces.

The hovering raven starts in `Glide` and repeats `Glide`, `raven_flyA`,
`raven_flyA`, `Glide`, `Glide`, `raven_flyA`, playing each clip once at its
original speed. Short crossfades soften clip changes. One glide per sequence
includes a brief, smoothly eased bank of up to 12 degrees, alternating sides
across cycles; the bird stays in place and is otherwise straight and level.
Its scene `animation` descriptor is preserved through editor save/open and
copy/paste, with playback in both game and editor. Animated decorative objects
do not use static collision geometry.

NPCs are loaded independently of scene objects. `public/npcs/manifest.json`
maps scene paths to individual NPC JSON files; no scene JSON changes are needed.
The desert loads `public/npcs/desert-traveler.json`, an adventurer who walks
the entire trail centerline, smoothly turns at the finish, and returns to the
start indefinitely. The relaxed 9-unit/second walk continues at the play/pause
overlay; reloading the page restarts the patrol at the player's spawn.
The traveler is noninteractive and nonblocking: neither player nor NPC obstructs
the other. NPCs are game-only and are not added to editor scene files.

Each NPC definition provides `id`, `name`, `model`, feet/root `position`,
uniform `scale`, internal `modelOffset`, `modelYaw` in radians,
`animation.clip`, and `animation.playbackRate`. The initial `ai` behavior is
`{ type: "patrol", mode: "ping-pong", route, speed, turnDuration }`, with speed
in world units per second and turning duration in seconds. Spawn must match
the route's first world-space point; model grounding adjustments belong in
`modelOffset`. References are URLs relative to the public root, not filesystem
paths. Model loading is shared, but skeletons and animation state are independent.
Missing or invalid referenced NPC resources fail the normal loading screen.
An optional `material: { roughness, metalness }` overrides the NPC's PBR surface
finish with values from 0 to 1, preserving its colors and textures. The traveler
uses roughness 1 and metalness 0 for a matte, nonmetallic appearance. Overrides
use independent materials without modifying the source model or other actors.

`npm run generate:countryside-desert` also exports
`public/routes/countryside-desert.json` from the exact trail centerline, including
surface heights. It does not overwrite NPC definitions or the NPC manifest.
This first behavior follows explicit routes without navigation, obstacle
avoidance, interaction, or saved progress. Future AI can add behavior types
without changing static scene placement.

### Traveling between the countryside and town

Follow the desert trail across the lowered drawbridge and through the open
gatehouse to enter town. The desert entrance reuses the town's gate, continuous
plank deck, rails, chains, raised portcullis, and matching wall sections.
Arrival is on the clear inner forecourt, facing into town. Walking out through
the town's east gate and past the outer end of its drawbridge returns to the
desert entrance, facing back down the trail, not the original desert spawn.

Travel is automatic and directional: nearby walls, ramparts, and NPC movement
do not activate it. Arrival points are outside return triggers, so standing
still cannot immediately send you back. A loading overlay covers unloading the
old level and preparing the destination. Release/repress movement after arrival.
After the first mouse capture, Escape opens the play screen and can resume the
game. If the browser will not recapture the mouse on Escape, mouse look is
limited by the screen edges until you click the game. Retry attempts the intended
destination rather than restarting the desert journey.

The current day/night phase is preserved and frozen while loading. Only the
active scene is retained: models, rendering batches, collision trees, lights,
animation mixers, and NPCs from the previous scene are released. NPC patrols,
decorative animations, and doors reset each time their level loads.

Each scene JSON owns its optional `arrivals` and `gates` fields; no external
connection registry is needed. A gate contains its ID, walk-through trigger
geometry, destination scene path, and destination arrival name. For example,
the town contains:

```json
{
  "arrivals": {
    "fromDesert": {
      "position": { "x": 710, "y": 0.1, "z": 0 },
      "yaw": 1.5707963267948966
    }
  },
  "gates": [{
    "id": "leave-town",
    "center": { "x": 850, "y": 0, "z": 0 },
    "normal": { "x": 1, "y": 0, "z": 0 },
    "halfWidth": 18,
    "minY": -0.1,
    "maxY": 28,
    "destination": {
      "scene": "entities/countryside_desert.json",
      "arrival": "fromTown"
    }
  }]
}
```

These fields sit alongside `skybox`, `lighting`, and `objects`. `start` is the
optional default arrival when loading a scene directly; gate travel uses the
explicit arrival name in the destination scene. Positions are feet coordinates;
the engine checks actual ground support and player clearance, then adds eye
height. Yaw is in radians. A gate's horizontal unit `normal` points in the
activation direction: walking across its `center` plane from the negative side
to the positive side loads the destination, without pressing E. `halfWidth`
limits the passage horizontally (including clearance for the player's radius);
`minY` and `maxY` are absolute world-space feet heights. Missing or obstructed
destination arrivals show the loading error/retry screen rather than falling
back to the wrong spawn. Scene paths are relative to `public`, begin with
`entities/`, and may contain subdirectories.

Scenes without gates still load normally. The editor preserves gates and
arrivals on open/save but does not visualize triggers or simulate travel;
edit these fields in JSON. `npm run generate:countryside-desert` regenerates
the desert's embedded metadata and static entrance from shared alignment
anchors, without modifying the town or NPC route. `npm run generate:town`
recreates the town's embedded east-gate travel configuration.

An alternative village is available as `public/entities/town.json`. Open it
with **Open JSON** in the editor. To play it instead of the default scene,
change the `loadObjFromJSON` path in `public/game.js` to `entities/town.json`.

The expanded town occupies 1520 by 1040 world units (four times the original
width and depth, sixteen times its area). Its street grid, central well, and
original market openings are preserved. There are 117 larger homes in six
layouts: two-room cottages, four-room farmhouses, townhouses, longhouses,
wide houses, and L-shaped inns with lower wings. Buildings have one to three
storeys, connected rooms on every floor, and usable switchback stairs with
turn landings and open stairwells. Larger plots replace rows of identical
small houses rather than crowding the streets.

Eight district market squares add 24 stalls to the original four canopy bays,
with wagons, merchandise displays, and stacked supplies. The northwest two-bay
stall retains its open interior facing the street and well. All stalls stay on
dirt. There are 459 roadside clutter props, plus market merchandise; barrels
are now roughly 6-8 units tall and crates 6-7 units tall against the 10-unit
player. Interior gardens remain, but the old perimeter foliage, boulders, rocks,
and cliffs have been replaced by a continuous stone city wall.

The defenses have 18 watchtowers, walkable ramparts 72 units above ground,
and lookout decks at 96 units. Enter towers from inside the city and use their
switchback stairs; parapets and stairwell guards protect the upper routes.
The centered east (+X) gate is permanently open, with its portcullis raised
and drawbridge lowered across a short moat. A cleared, paved forecourt connects
the gate to the existing streets; the former house on that plot is removed.
Exterior dirt provides a landing beyond the bridge. The fortifications reuse
cleaned, generated models derived from the bundled CC0 Kenney Castle Kit.

Run `npm run generate:town` to regenerate the buildings, markets, defenses, and landscaping
deterministically. It replaces the old named house assemblies and generated
objects named `Town house ...`, `Expansion ...`, `Foliage ...`, `Clutter ...`,
`Border ...`, `City wall ...`, `Door: ...`, and `West/East/North/District market ...`; edits to those
objects will be overwritten. Old `Cart ...` and `Supplies ...` placements are
replaced by the new clutter and market supplies. Other landmarks and scene
sky/lighting settings are retained. Use `npm run generate:town -- --market-only`
to restore just the market layout and clear vegetation/clutter from its footprints
without rebuilding the other districts.
Use `npm run generate:town -- --lamps-only` to move street-lamp assemblies onto
the nearest clear dirt without rebuilding other objects. Placement checks the
actual timber-base footprint, leaves a half-unit gap from cobblestone and stone,
and moves each lamp and its timber support together. Full town generation also
applies this check.
Generated `Door: ...` objects are also replaced, including their interaction flags.
The game shares collision trees between repeated models, uses a spatial collision
index, and batches repeated static OBJ meshes for rendering large scenes.
The loading counter measures scene placements, not unique model downloads: the
town's 31,832 placements reuse 66 OBJ models. Each OBJ/MTL combination is loaded
and parsed once per scene, and material libraries are shared across models within
that load. Placement preparation uses short time slices with shared browser
yields and throttled progress updates instead of a timer for every placement.
Large scenes cull individual instances outside the camera's view, including
behind it, rather than drawing a whole batch whenever any part is visible.
Static transforms are cached; interactive doors remain dynamic and collision
geometry stays available independently of rendering. The game's render distance
is 320 world units, with fog becoming opaque at 300 to hide the cutoff; adjust
`renderDistance` in `public/game.js` to change this. The editor keeps its wider view.

Street-lamp models automatically get warm point lighting at their lanterns and
glowing inset panels in both the game and editor. The nearest eight lanterns
cast local light; distant lanterns retain their glow. Lights follow each lamp's
position, rotation, and scale, including editor transforms, copy/paste, and
undo/redo, and are recreated from the model when a scene opens. Their lighting
is independent of the scene's ambient/sun/local-light strengths. Lamps and their
glowing panels automatically fade on at dusk and off at dawn, following the same
sun-elevation transition as the stars. Fixed Night and Space skies keep them on;
other panorama skies and None keep them off. The fixed light pool avoids hundreds
of dynamic lights; street lamps do not cast shadows. Nearby lighting fades in,
and outgoing lamps fade out before their light slots are reassigned, avoiding
abrupt changes while walking. Distant lantern panels retain their nighttime glow.

The game plays the numbered full music tracks in order and restarts the playlist
after the last track. Music begins loading immediately and starts as soon as the
browser allows; if autoplay is blocked, the first interaction starts it. Use the
speaker button on the loading/play screen to mute or unmute music. Open **Options**
on the play/Escape screen to adjust music
and sound effects independently; settings are saved in browser storage. Forest
ambience in both countryside scenes blends between day and night with the sky.
Music and ambience continue while the controls screen is open. F3 displays the
current music track in the debug overlay.

Player footsteps, jumps, and landings use the surface of the ground beneath the
player. Walking NPCs also make surface-specific footsteps, spatialized and
attenuated relative to the player's position and controlled by the SFX volume.
Scene objects may have an optional `footstepSurface` property with the
value `dirt`, `stone`, `wood`, or `water`; untagged ground defaults to dirt.
Select an object in the editor and use **Footstep surface** to edit or clear its
tag. The countryside and town generators tag their known walkable surfaces.

The town uses the procedural **Sky** atmosphere with drifting clouds, stars, and a moon,
starting at sunrise when you first click to play. Loading and waiting at the
initial play screen do not consume daylight. Its full cycle is **240 seconds:
120 seconds of daylight and 120 seconds of night**, with balanced twilight
around sunrise and sunset. The editor's
Atmosphere panel can change the cycle duration, starting hour, clouds, and stars.
The full moon rises opposite the sun at sunset and sets at sunrise, fading near
the horizon. Its cratered surface is generated locally without another download.
Stars rotate around a celestial pole tilted 45 degrees above the northern
horizon, once per game day, with individual stars rising and setting. Both
motions follow the saved cycle clock, not the camera. This is a stylized sky,
not a calendar-based lunar-phase or astronomical simulation.

In the game, use WASD to move, Shift to run, and Space to jump. Scene meshes
block the player, who automatically steps onto obstacles up to one-third of
the player height (currently 3⅓ world units).

Every town entrance has a matching, uniformly scaled village-pack door, and
all generated homes are available for interaction. Interior framed passages
remain open so rooms and upper floors are reachable without locked doors.
While playing, aim the crosshair at an enabled door within 12 world units and
press **E**. The prompt shows **Open door** or **Close door**; each press runs
one distinct action and holding E does not repeat it. Doors swing around their
hinges, update their collision geometry, and pause if the player obstructs
their swing. Press E again to reverse an obstructed door or move clear.
Interaction cannot reach through walls or other objects. Door sounds are
positional and use the sound-effects volume.

Select a door in the editor to change **Available for interaction (E)** or
**Starts open in the game**. These settings support undo/redo, copy/paste,
and saving/reopening scenes. The editor keeps the closed pose for placement;
gameplay state is temporary and resets to the saved initial state on reload.
Scene objects opt into door behavior with a `door` descriptor, for example:

```json
"door": {
  "interactable": true,
  "initiallyOpen": false,
  "sound": "door",
  "hinge": { "x": 0.35, "y": 0, "z": 0.35 },
  "openAngle": 1.5707963267948966
}
```

The hinge is in the model's local, unscaled coordinates; `openAngle` is relative
to the closed pose in radians (negative angles reverse the swing, up to 180
degrees either way). Missing fields default to a non-interactive, closed door,
a hinge at the model origin, and a 90-degree swing. The default `door` sound
alternates between wooden effects for each direction; `gate` selects a heavier
open/close pair, and `portcullis` uses a metal lift sound and heavy gate close.
The example hinge matches
the FertileSoil village doors. `Door.open()` and `Door.close()` (or the matching
`DoorInteractions.openDoor(object)` / `closeDoor(object)` actions) are separate,
idempotent operations, not a toggle.

Choose a **Skybox** in the editor toolbar to preview one of the supplied
panoramas. The selection is saved with the scene and loaded by the game; the
game's fog color follows the selected sky. Changing the sky also applies its
lighting preset. Adjust **Scene lighting** in the right pane to customize the
ambient sky and ground colors, ambient strength, sun/moon color and strength,
and the fixed local light's strength. Reset restores the current sky's preset.
The editor and game share these settings; the asset preview keeps its own lights.

The selector also offers three procedural skies: **Sky**, **SkyMesh**, and
**SkyNode**. The Atmosphere panel exposes the sun direction and disc, scattering,
absorption, and cloud settings. Changes appear immediately and are saved with
the scene. Exposure affects the entire scene, not just the sky. Procedural
skies use a brighter daylight lighting preset when first selected. Choose
**Day**, **Night**, **Day/night cycle**, or **Manual** in the Atmosphere panel.
Day and Night set the sun elevation; all three modes reset exposure and apply
matching lighting presets. Their atmosphere and lighting remain editable.
Enable **Stars** to show the rotating star field at night; it fades at twilight
and individual stars fade at the horizon. This toggle does not hide the moon.

The cycle starts at the configured hour (0 is midnight, 6 is sunrise, 12 is noon) and repeats
over the configured duration, which defaults to 300 seconds. It moves the sun,
rotates the stars, moves the moon opposite the sun, and blends the scene lights
and game fog between day and night. Fixed Day, Night, and Manual modes keep
celestial positions fixed while clouds can still animate.
During the cycle, Scene lighting controls edit the daytime baseline; the night
endpoint uses the built-in night preset. The saved starting hour is used whenever
the editor reopens the scene or the game loads it. Selecting Manual keeps a fixed,
editable sun position and lighting.
In the game the cycle begins on the first successful pointer lock and continues
when the pause overlay is shown; resuming does not restart the day.

Sky uses Three.js's WebGL renderer; SkyMesh and SkyNode use its WebGPU renderer,
which can fall back to a WebGL 2 backend when native WebGPU is unavailable. The
editor switches renderers when needed. If a sky cannot initialize, the editor
reports the error and retains the previous sky. The game similarly reports a
failed sky without replacing its current background. A modern browser with
WebGL 2 support is required.

**None** restores the default background, fog, and lighting. Older scene files
containing only an object array retain the original game lighting. Scenes with
a skybox but no saved lighting use that sky's preset. Newly saved scenes include
`skybox`, `lighting`, and `objects`; `skybox` is `null` for None, a panorama ID
for an image sky, or `{ "type": "sky" | "skymesh" | "skynode", "parameters":
{ ... } }` for a procedural sky. Missing parameters use their defaults;
invalid types and out-of-range values are rejected. The editor and game use
the same schema. Sky and lighting edits remain outside object undo history.
Procedural skies also save `timeOfDay`, for example
`"timeOfDay": { "mode": "cycle", "duration": 300, "startHour": 12,
"stars": true }`. Duration is in seconds (10–86400); the starting hour is
at least 0 and less than 24. Older procedural scenes without `timeOfDay` load
in Manual mode, preserving their saved sun, exposure, and lighting.
Select **Day** to apply the brighter new defaults to an older scene.

For example, `"skybox": { "type": "skymesh", "parameters": {
"elevation": 15, "cloudCoverage": 0.6 } }` uses defaults for the remaining
parameters. Sun angles are in degrees. The editor shows the applicable limits;
JSON accepts these ranges:

| Parameters | Range |
| --- | --- |
| `elevation`, `azimuth` | -90–90, -180–180 |
| `exposure`, `sunSize` | 0–2, 0.01–10 |
| `rayleigh`, `mieCoefficient` | 0–10, 0–2 |
| `mieDirectionalG`, `mieDirectionalGSpread` | -0.99–0.99, 0–1 |
| `absorptionScale` | 0–100 |
| `cloudCoverage`, `cloudDensity`, `cloudElevation` | 0–1 |
| `cloudScale`, `cloudSpeed` | 0–0.01 |

`showSunDisc` is a boolean; `mieColor`, `mieAlbedo`, and `absorptionColor` are
six-digit hexadecimal colors. Selecting a procedural sky displays its default
values. The descriptor's `type` distinguishes the new format from legacy
string skybox IDs; no separate scene version is required.

The upgraded glTF loader does not support the obsolete `MSFT_texture_dds`
extension; assets using it are reported as unsupported rather than rendered
without their DDS textures.

## Assets

Available from https://opengameart.org/ and https://www.kenney.nl/assets/