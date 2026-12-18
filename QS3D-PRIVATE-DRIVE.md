# QS3D Private Drive candidate — no public activation

Strada's releases remain solo. This adds an optional operator-owned deployment component for the existing MIT-licensed Private Drive client protocol, independently backed by SQLite on Node 24+. Neither HMC nor current Strada origins, tunnels, tasks or data are changed. Never use upstream operator tokens, room codes, database files, accounts, frames, or hosted environment bindings.

## Factory and safeguards

- server/qs3d-private-drive-upstream.mjs derives from server/index.js in Leonxlnx/Strada at 49c6e860c5370dbeac152e8b1a59f57cb88c219a. Upstream MIT notices in LICENSE apply. Only exchange semantics are vendored, not the Workers dispatcher or hosted bindings. Changes expire a create replay without extending its lease and retire changed/closed invite digests for 24h; no trip log or roster.
- server/qs3d-private-drive.mjs adapts the parameterized upstream SQL to node:sqlite. A private origin, explicit DB path, and locally issued independent host digest are required. Host create uses SHA-256 and constant-time verification, and the origin must match exactly. POST only; no CORS, no cookies, bounded request bytes plus instance/client/room rate guards (see QS3D-PRIVATE-DRIVE-RENDERED.md), no write to a remote database. Seat keys are stored only as SHA-256 digests. The SQLite store still holds the single current room, short-lived pairing PIN, latest frame / signaling blobs and retired invite digests; do not expose it or place it in dist.
- Each independent service has one room slot and two seats, same protocol as original. A reconnect/replay for an active seat is allowed without extending initial invite life; closed/replaced room digests are retired for 24 hours. Operator rotation revokes the old create secret, not a still-active seat. End the old room before rotation requiring instant seat revocation. No analytics or logging of request bodies, tokens, invite codes or telemetry.

## Isolated 181 validation

    node --test tests/qs3d-private-drive.test.mjs
    node tests/qs3d-private-drive-browser.mjs

Set CHROME_PATH to a Chrome/Chromium executable for the second test. It uses src/private-link.js of this fork unchanged and two independent Chromium BrowserContexts over loopback, without starting a full 3D scene. It checks the native browser client admission/PIN/timestamp, bidirectional HTTP relay, and remote close. It explicitly disables optional WebRTC so this tests the fallback; same-LAN/cellular P2P and real two-player 3D remain separate rollout gates. The tests make their SQLite stores only in temporary folders and remove them.

For manual loopback server setup, use Node 24 and an isolated operator-only folder outside the repo and public releases. Restrict the folder ACL to the operator and intended service identity on Windows (and verify the ACL before issuance), or chmod 0700 on Unix.

    node tools/qs3d-issue-drive-host.mjs ABSOLUTE_OPERATOR_FOLDER
    node tools/qs3d-private-drive-loopback.mjs

Windows requires STRADA_PRIVATE_DRIVE_ACK_WINDOWS_ACL=1 after checking the restricted folder. The issuer writes a strong LCG-free 32-byte operator token and its digest into separate files, never logs their contents, and refuses replacement. Supply the digest file to the process, not the plaintext token. Set STRADA_PRIVATE_DRIVE_ENABLE=1, STRADA_PRIVATE_DRIVE_PORT to a unique unprivileged loopback test port, STRADA_PRIVATE_DRIVE_DIGEST_FILE and STRADA_PRIVATE_DRIVE_DATABASE to absolute private file paths. The standalone launcher responds only to /api/drive and binds 127.0.0.1, without a public ingress route.

## Pending release gate

Review this change and run 3D gameplay in two controlled browser/device clients with the static origin mounting createPrivateDrive().handle(req,res) before its static-only method/route guard. Production origin must be https://strada.qs3d.site and the SQLite path must be distinct from the static release and all original-host data. No Cloudflare Worker, no external database or authentication tokens. Do not activate ingress until approved, run place/rejoin/close and cold-start tests, verify rollback back to static solo, and verify TLS and same-origin behavior. Never copy browser or hosted credentials into Git or the public URL.
