# QS3D model pack

This is a hosting-only enhancement for upstream commit 49c6e860. The official pack builder and the existing runtime decoder are used without changing the game bundle or styles. The command below must target an empty scratch directory outside the production release:

    npm ci --ignore-scripts
    npm run build
    node tools/qs3d-compose-upstream-packs.mjs dist ./qs3d-pack-build

Serve the generated qs3d-pack-build/dist/ with the standard QS3D solo origin and the same license files. The command preserves the original direct models and provides /direct.html as the original entry. The packed subsets are gzip files read by the app: serve them as binary without HTTP Content-Encoding gzip. Do not commit generated packs.

Exact closure: all 69 original non-HTML files unchanged; 28 decoded slices equal their originals. In a fresh Chromium WebGL2 controlled loopback A/B (2 MiB/s, 75 ms), both variants drove and had no errors. Ready time was 43.787 to 38.885 seconds, startup payload 80,765,738 to 73,103,378 bytes, and requests 60 to 39. This is one controlled run, not a public-client speed guarantee. Large terrain textures are unchanged.

The packed index, original direct entry and exact application JS were verified over HTTPS after the change. Solo only.