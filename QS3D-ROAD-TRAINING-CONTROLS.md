# QS3D optional training controls

This branch is based on Strada upstream 49c6e860 and changes only the optional practice build. For production packaging, keep the existing site homepage, direct fallback, original game bundle, Private Drive routes and models. Build in an isolated checkout and add ONLY the training HTML and its uniquely named entry asset to the exact prior static release. No account data or host token belongs in this release.

    npm ci --ignore-scripts
    node --test tests/qs3d-training-controls.test.js
    npm run build
    node tools/qs3d-training-page.mjs

Open /tap-lai.html from the same origin (or /?training=1 in the separate local build); the file refers to unchanged CSS and the new hashed training JS. The existing static router can serve the filename and asset without routing changes. The packaged build does not copy models from git; the UI uses the unchanged existing same-origin models, plates, sound and surface assets.

- Drag the wheel with mouse/touch (clockwise steers right); it smoothly centers on release and clears immediately on pause/blur. A/D/joystick take precedence when active. Low-speed steering rack lock defaults to +10%, adjusts 0–20%, and returns to stock by 65 km/h. Training wheel is active only in solo free drive. On coarse pointers two 44px Ga/Phanh pedals are in the training panel, using the stock TouchDeck with separate fingers; stock duplicates are hidden while the panel is visible.
- J/L (also buttons) signal left/right; visible lamps flash on the player vehicle. K latches the parking brake only near stationary (under 2 km/h). Native Space remains a momentary hand brake. C or Góc nhìn cycles original five cameras.
- U or R/D selects reverse/forward only at or below 0.25 km/h; accelerator and brake keep their ordinary meanings. At the very start of the original corridor the world cannot reverse past its endpoint, so drive a few metres before practicing backing. Tire contact, torque and longitudinal dynamics still run in the existing physics step.
- Choose auto/manual while stopped under Thiết lập tập lái. X/Z or +/- issue true native manual paddle commands, including the stock downshift redline guard. Rebind six practice actions via settings; duplicate selections swap mappings and core stock movement keys are reserved.
- The training mode emits a same-window strada:training-sample custom event around 10 Hz, with elapsedMs/speedKph/signal/parkingBrake/headingRad/worldX/worldZ/roadDistanceM/lateralM/gear/transmission/movingReverse. This is local telemetry for future authored drills, not proof of a sanctioned maneuver. A turnaround must be attempted only where the authored course permits it; there is no instant U-turn button.
- Training does not count DAT hours/distance and is not an official test or a replacement for supervised training. No exam scoring is claimed by this controls-only lane.

For Chromium smoke on WIN11-181 set STRADA_TRAINING_ASSETS (prior verified static dist) and CHROMIUM_EXE, then run node tests/qs3d-training-rendered.mjs. Software WebGL does not establish real iPhone hardware FPS.
Portrait native pedal test: set CHROMIUM_EXE and run node tests/qs3d-training-touch.mjs. This checks actual Chromium multitouch, stock input and vehicle dynamics without requiring a second GPU-heavy scene.
