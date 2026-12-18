# Optional shared Strada group-drive foundation (isolated staging)

This candidate lives separately from the public, keyed two-seat Private Drive and is not connected to either public game origin. It does not replace the solo game or its existing static files. It does not enable anonymous creation/matchmaking. It does not mirror the original site's service, secrets, rooms or player data.

One operator with a valid salted host key opens one shared room. Participants enter the generated invitation and are pending (no roster/telemetry) until the host verifies the participant's four check digits. Each admitted seat holds an independent 256-bit browser secret. The host may revoke a specific participant or end the room; any guest may leave. Admission, expiry, revoke, replay and own-frame authorization apply even if a caller uses the HTTP endpoint directly. Room/seat keys, inbox and frames are in memory only. Do not log request bodies or raw network addresses. A service restart disbands the prototype room.

Default hard limit: 32 simultaneous seats including host; configurable up to 64 in code but not qualified above 32 simulated seats. One room per process, 4 pending/8 total per pseudonymized IPv4 address or IPv6 /64, globally bounded admission and 12 requests/sec/seat. The route requires exact Host and Origin; production mode requires verified edge IP from loopback with XFF ignored. A joining peer has 45s pending, host/seat 120s heartbeat expiry and total room lifetime 2h. Replay sequence is monotonic per authenticated seat, latest validated frame only, no race history.

Nearby interest uses 160 m road cells and a 285 m radius; at most 8 closest visible peers are relayed per client snapshot. An authoritative revisioned roster is returned only when changed. Distributed synthetic 4/8/16/32-client load evaluated 360/720/1440/2880 updates: at most two candidate records inspected per spread-layout query and never more than eight dense results. A dense cell can still require scanning its finite admitted occupants; this is not a promise of unbounded hardware or scale and not an Internet latency benchmark.

The optional local browser adapter uses independent lite traffic meshes in the original renderer, wrapping draw only. Remote ghosts do not alter solo physics, race scoring, damage, or collisions. This fixture uses explicit staging diagnostics context for the renderer; a proper public player-facing lobby, start screen and phase controls still need an upstream integration. WebRTC remains optional/untested for this group protocol; the fallback is authenticated HTTP only.

Verification on isolated WIN11-181:

    node --test tests/qs3d-group-drive.test.mjs
    node tests/qs3d-group-rendered.mjs

The rendered harness takes CHROME_PATH and STRADA_STATIC_ROOT (immutable existing packed Strada dist); it never modifies that dist or starts a public listener. It shares one browser process via three independent contexts, sequentially warms Strada scenes, checks separate geometries for peers with the same car choice, and tests departure cleanup. It uses an ephemeral independent operator key in memory with no console or URL echo. Do not run GPU-heavy jobs alongside the rendered fixture. No keys, DBs, footage or runtime assets are included in Git.

Before any public change, integrate a clearly separate group menu and optional route, keep solo and existing two-seat direct fallback, test a real network run at intended capacity/latency, measure WebGL mesh/FPS budgets across hardware and phone, and decide whether to support group collision/authoritative race scoring. Do not describe two-person stock compatibility or simulated 32 seats as infinite capacity.


## Independent load and rendered check outcome

On the 181 staging host, all 5 group server tests passed. A second transport probe used the loopback HTTP server with staged TEST-NET source headers, 4/8/16/32 independently admitted simulated clients and ten frames apiece: 40/80/160/320 successful POSTs, max 312 JSON bytes/frame in the spread layout, no full roster on ordinary frames. This is a deterministic local run, not Internet capacity or a production auth change.

Actual three-context attempt: all three independent 600×355 WebGL2 Strada scenes finished loading; the group operator/guest admission path executed, but the gate that all contexts display both other vehicles timed out. Do not mark group renderer complete or activate. The rendered fixture has additional sanitized diagnostics for a coordinated retry. Existing public solo and two-seat modes were not touched.


### Parked-renderer source regression

Pinned application frame does not call Renderer.draw in stationary/parked mode after its dirty flag clears; its normal two-seat feature marks gameplay active through state.pair. The group preview intentionally never injects a two-seat physics object. It now calls the upstream invalidator on changed peer pose, addition, removal or adapter disposal without rewriting the stock parked gate or redrawing on sequence-only repeat. Deterministic test node --test tests/qs3d-group-ghosts.test.mjs covers parked wake, two distinct same-model meshes, unchanged idle and cleanup. This is a source-based fix while the real three-context retest is pending the exclusively coordinated 181 renderer slot; it is not a live or end-to-end group pass.


### A/B result: real rendered group

A (082290ec12fe09501244fac25f9d3087888f000f) loaded all three 600×355 Chromium WebGL2 scenes but timed out waiting for two distinct remote scene meshes per context. B (222ea9e15d090399ab99be9f2094f9f55a2e9b17), using identical immutable Strada static files and loopback staging origin, passed after enabling parked-scene invalidation.

B: all three authenticated clients were admitted to the same room, rendered both other same-model cars as independent meshes, drove 3.44–3.48 m at 31.5–31.6 km/h, observed peer movement and removed a departing peer from both remaining rosters/scenes. Host closed the group. 408 successful relay calls, zero rate throttles, external network requests, static HTTP errors or JS Runtime errors. Browser subprocesses and temporary staging state closed. This is three software WebGL2 contexts on 181, not three physical devices; 4/8/16/32 remain simulated transport only. Optional WebRTC, competitive scoring, group collisions, public lobby and production release were not part of this pass.

