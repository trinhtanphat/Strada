# Closed Strada U-turn practice candidate

Separate optional entry /tap-quay-dau.html. It does not replace the stock
game, Private Drive, or /tap-lai.html, and no existing stock assets are
repacked. It is a closed coaching exercise, not a real road, licensing test
or logged DAT distance/time.

- The pad is built from the reviewed Strada 530–598 m route interval using
  actual road coordinates and the purpose-built graduated left apron.
  This is a separate scene: the stock forest is never inserted, so there
  is no fake asphalt overlay over a forest or invisible collision.
- The native vehicle uses exactly the existing fixed timestep and the
  training controls; the closed adapter supplies the actual apron height,
  road grades/crossfall, paved tire contact, and matching rigid lateral
  barriers. Two physical end caps constrain the pad itself. The low-speed
  practice limit is 18 km/h. No automatic U-turn and no world-position scripts.
- The visual car is an original simplified practice sedan, not the stock
  high-detail road player. Graphics fidelity and multiplayer are outside
  this separate practice page. The carrier road scene stays unmodified.
- The occupancy sensor requires installed scene meshes, bound prop
  registry and physics, closed session/actual actor registry, all rendered
  actor mappings and freshness. Unknown or detached sensors do not give credit.
  With traffic spawning disabled this intentionally models an empty closed
  pad. Pressing Quan sát selects an overhead view but is not used as
  evidence of an empty pad.
- Coaching uses authored approaches at d=545–585, actual signal/heading
  steps and an exit at d=552–556. No real account, traffic measurements or
  credential/report sharing. Merely driving through a gate is not passing.

Build with Node on the 181 checkout: node tools/qs3d-build-closed-practice.mjs.
It creates dist-closed-practice/tap-quay-dau.html plus one uniquely hashed
new module; copy only those two files to an isolated replacement release
if approved. There are no remote model/assets requests in this page.
Run node --test tests/closed-practice-session.test.mjs for native physics
and the occupancy adapter. With CHROME_PATH set, run
node tests/closed-practice-browser.mjs to check actual WebGL + trusted
keyboard input on a disposable loopback port.
