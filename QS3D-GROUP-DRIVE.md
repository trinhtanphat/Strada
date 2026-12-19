# Strada invited group driving

The optional Phòng lái nhóm page (/phong-lai.html) overlays the pinned stock Strada renderer. Each admitted participant drives a separate local car. Other nearby players appear as non-colliding cars; there is no shared steering, competitive scoring, or official road-test grading. Existing solo, two-seat Private Drive, direct, Tập lái and Quay đầu routes are not replaced. The optional root HTML patch adds only an accessible link in Pause; it never changes the current solo JS/CSS and should be applied to the latest root shell only.

Host uses the existing operator key. Guests provide the room code to request a seat and send their distinct PIN to the host outside the game. The host sees the guest ID but not the PIN; five incorrect guesses lock that request; reject/reissue if needed. Pending guests see neither other guests nor telemetry. Admission alone never starts the ride. The host presses Bắt đầu after at least two valid seats, with a coordinated countdown. Guests can leave; host can revoke or close. No URL, localStorage, server output, Git, or player DB contains the key, a guest PIN, or a seat secret. Use trusted TLS/same origin and do not log HTTP bodies.

Capacity by default: one active room per process, at most 32 players including host; at most 8 total and 4 pending per IPv4 / IPv6 /64, up to 8 nearest cars relayed. Photos and high-resolution games may still vary by device. Transport checks are artificial local/pseudonymized network tests, not 32 hardware devices or an unlimited room. Traffic and scoring in normal solo are unchanged. Group rooms/frames are in memory, not Private Drive SQLite, and do not survive a restart.

## Build the exact additive overlay

    node tools/qs3d-build-group-lobby.mjs <signed-current-dist> <separate-overlay>
    node tools/qs3d-assemble-group-origin.mjs <existing-origin-file> <candidate-origin-file>
    node tools/qs3d-link-group-from-root.mjs <existing-index.html> <candidate-index.html>

The renderer builder verifies the full pinned stock JS SHA-256 before patching one bootstrap anchor, and gives output a content-hashed filename. It deliberately expects the pinned stock SSOT JS and stock-packed HTML to remain available: if current solo shell selects a newer Sharp bundle, supply a separate immutable stock template for the group overlay, and apply the root link to current Sharp shell instead. Retain current dist and exact stock packed model assets; keep the overlay outside static root. The router serves exactly the group HTML/assets and /api/group-drive and otherwise invokes the existing router. New tools do not touch the existing private SQLite, operator digest or tunnel. Production configuration is opt-in and requires existing Private Drive authority, same-origin/trusted loopback proxy, explicit absolute group overlay and guard-file paths. No extra raw-key read is needed. Never expose the origin directly.

    STRADA_GROUP_DRIVE_ENABLE=1
    STRADA_GROUP_DRIVE_TRUST_TUNNEL_IP=1  # enable only after verifying Cloudflare ingress; leaves two-seat trust untouched
    STRADA_GROUP_DRIVE_OVERLAY=<separate absolute folder>
    STRADA_GROUP_DRIVE_DRAIN_FILE=<absolute operator-only file path outside static serving>

Before restarting a release with groups enabled, create the zero-byte drain file (allow existing players to finish) and read direct loopback GET /__qs3d_local/group-activity. Exact local socket/Host required; proxy/Origin/browser-forward headers rejected. Only aggregate occupied/draining fields are returned; check both draining:true and occupied:0 before restarting. Keep drain file until replacement is verified, then remove it. Source gate refuses new creates while drained so there is no new-create check/use race. This is deliberately separate from the existing two-seat active-room restart guard; check both.

## QA

    node --test tests/qs3d-group-drive.test.mjs tests/qs3d-group-ghosts.test.mjs tests/qs3d-group-overlay.test.mjs
    node tests/qs3d-group-http-load.mjs
    node tests/qs3d-group-http-nat.mjs
    node tests/qs3d-group-rendered.mjs

The renderer fixture requires CHROME_PATH, STRADA_STATIC_ROOT and STRADA_GROUP_OVERLAY of an isolated candidate; it uses ephemeral local ports/credentials and separate Chromium contexts. Don't run it alongside another software-renderer job. Use the public origin only after authorization and after testing final combined coverage.
## Optional larger room (QS3D on 181)

Set STRADA_GROUP_DRIVE_MAX_SEATS=64 in the group origin process to opt in to 64 seats including the host. Valid settings are 2–128; unset remains 32. Validate configuration in the normal release process before switching an idle service. This does not create unlimited rooms or players: the service still accepts one host-operated room, requires guest PIN approval, and renders up to eight nearby cars per participant. The 64-seat profile allows at most 400 group requests/s globally while retaining 44 requests/s per IP, existing per-seat/NAT limits and the 2 KB body bound. The ordinary solo and Private Drive routes are unchanged.

## Optional large-room profile (65–128)

Opt in with a configured seat maximum of 65 to 128, including the host. At most one active room per server process is unchanged. The browser reads the admission response; there is no separate UI admission limit. Above 64 configured seats, guest racing telemetry is scheduled every 520 ms, while the host and the usual 2–64 profile stay at 210 ms. Local steering, physics, admission and countdown are unchanged. Guest-only ghost extrapolation covers the longer interval; dense visibility stays at 8 cars. The existing global 400 requests/s ceiling stays in place, as do the per-IP, per-seat, NAT, payload and idle limits. This is not unlimited; avoid promising synchronized nearby positions at production hardware speeds. The >64 profile requires the new paced browser on create/join; legacy URLs keep their original bytes so cached subresources are not silently replaced. For this rollout, pass the currently shipped phong-lai.html as the third argument to the overlay builder; the builder verifies its pin and changes only the hashed game entry, keeping all credit/discovery text. Deliver a fresh content-hashed group overlay and use the existing idle/drain release procedure only after separate approval.
