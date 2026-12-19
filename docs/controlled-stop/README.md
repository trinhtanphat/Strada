# Controlled stop candidate

This independent entry point uses the exact closed-practice sources and package lock from 8019a48ed205984e86ca0e641a32a3566dc50526.

From the repository root with Node 24.21.0: run npm ci, then node --test tests/controlled-stop-session.test.mjs and node tools/qs3d-build-controlled-stop.mjs. Set CHROME_PATH to a trusted local Chromium binary and run node tests/controlled-stop-browser.mjs to repeat the loopback browser proof. Results in browser-proof.json were captured with SwiftShader and trusted keyboard and touch events, not physical iPhone or FPS measurements.

The static closure is only the HTML file and its hashed JavaScript listed in browser-proof.json. It does not need a server API or external assets. If later released, serve the closure as an additive route; do not replace the stable site directory, group mobile, or renderer.
