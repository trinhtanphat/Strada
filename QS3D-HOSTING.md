# QS3D Strada

This hosting branch is separate from the checked upstream refs. Upstream: [Leonxlnx/Strada](https://github.com/Leonxlnx/Strada), verified commit `49c6e860c5370dbeac152e8b1a59f57cb88c219a`. At the time of forking, upstream published one branch (`main`) and zero tags. The official fork was requested with all branches, then its advertised branch and tag refs were compared to upstream. Upstream MIT and the included dependency notices apply.

QS3D serves the locally built solo game only. It does not copy the original hosted Multiplayer service, pass, room, or player data. The original Sites publication uses a lossless model packing step; a normal static build serves the same content in split files. Raw transfer names/sizes, shell markup, and multiplayer availability can differ.

## Build and serve

```powershell
npm ci --ignore-scripts
npm run build
node tools/qs3d-static-origin.mjs
```

Listens only on 127.0.0.1:18829. Optionally set `STRADA_STATIC_ROOT` to the reviewed release directory. Publish only that directory. Ship LICENSE, THREE-LICENSE.txt and QR-LICENSE.txt with every release.
