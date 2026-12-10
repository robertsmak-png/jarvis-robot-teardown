# Jarvis for taking robots apart

A Unitree G1 floats over your webcam and you take it apart with your bare hands.
Fists apart: the limbs come off. Again: the shells split. Again: every joint falls into its parts.
Pinch a part and a card shows who makes it.

No headset. Just a camera and a browser tracking your hands.

## Credits

- **Hand tracking and gestures:** Ilya Savkin's V8 engine app (Volvex AI). This repo does not include his code. Get the app from Ilya and copy the files listed below.
- **Robot model:** Unitree G1 from [MuJoCo Menagerie](https://github.com/google-deepmind/mujoco_menagerie/tree/main/unitree_g1), (c) Unitree Robotics, BSD-3-Clause. See `models/LICENSE-unitree-g1-BSD3.txt`.
- **3D engine:** three.js (MIT).
- Built with Claude Code.

## Setup

1. Install Node.js 18 or newer.
2. Get Ilya Savkin's V8 engine app and copy from it into this folder:
   - the whole `hands/` folder
   - `src/hands.js`
   - `src/smooth.js`
3. Run:
   ```
   npm install
   npm start
   ```
4. Open http://localhost:8405 in Chrome and allow the camera.

Use a different camera: `http://localhost:8405/?cam=<part of the camera name>`

## Controls

| Hands | Keys | What happens |
|---|---|---|
| two L's | A | robot appears |
| two fists apart | ] | one level deeper: 1 limbs, 2 shells, 3 every part |
| two fists together | [ | back one level |
| pinch + drag | mouse drag | turn the robot |
| two pinches | | move and resize |
| pinch a part | click | part card with suppliers |

Also: 0 to 3 jump to a level, M x-ray, B black background, I hide panels, P save PNG.

## Read this before you quote it

- The parts inside the joints (motor, gearbox, bearing...) are illustrative shapes, not the real G1 internals.
- Supplier cards come from public sources (Unitree IPO filing, supplier statements, teardowns). Each card shows its source type: FILING, SUPPLIER, TEARDOWN or OWN.

Made by Robert Smak for the WHO BUILDS THE ROBOTS? series.
