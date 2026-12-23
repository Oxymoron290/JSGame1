# JSGame1

This is a test of [threeJS](https://threejs.org/) and [socketJS](https://socket.io/) to create a 3D multiplayer game in the browser.

also investigate dat.gui and stats.js

## Run and create scenes

Install Node.js, then run `npm install` and `npm start`. Open
http://localhost:3000 for the game or http://localhost:3000/editor.html for
the scene editor.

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

Use **Transform pivot** to position the move, rotate, and scale handles at the
model's original origin or its bounding-box center. Position fields show and
edit the chosen pivot's coordinates; rotation and scale also use that pivot.
Dropping models and grid snapping also place the chosen pivot. Switching pivots
does not move the model. Saved JSON always uses the original model origin so
scenes remain compatible with the game.
For multiple objects, origin mode uses the last selected model's origin and
center mode uses the combined selection's bounding box.

**Save JSON** downloads a scene file; **Open JSON** reopens saved scenes or
existing scene files. To use a saved scene in the game, place it under
`public/entities` and call `loadObjFromJSON` with its relative path in
`public/game.js`.

## Assets

Available from https://opengameart.org/ and https://www.kenney.nl/assets/