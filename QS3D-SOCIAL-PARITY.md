# Strada social-preview and attribution parity

This hosting-only patch is based on release packing from upstream 49c6e860c5370dbeac152e8b1a59f57cb88c219a. It restores the public authored game's head declarations and the existing dependency MIT credits. The preview URL and preview image are same-origin on QS3D. The upstream host's injected Cloudflare script must not be copied.

After building and independently verifying the packed static dist as described in QS3D-LOSSLESS-PACK.md:

    node tools/qs3d-restore-social-meta.mjs SCRATCH/dist media/Strada.png

The tool verifies poster Git blob e5aa8a10b2c091ff69206304dc34f9a6f3efb7ba, 1440x810, and asserts that runtime script tags and the complete remainder from closing head through closing HTML do not change. This host continues to serve the solo game only.

Verified packed / SHA-256 b83e83c6793d14fce4a6305af20c5aa8506250ba4041779a2c5c38f0ec8f2ce5
Verified fallback /direct.html SHA-256 33017f5a1ed2b65013df2b1bf1f61807a606f7320ee58ae61f1af6ec62cc9bff
Verified /strada.png SHA-256 f4ae901ceced0c4d1f286b21dd7d008d72fa16e82d706bdf861613e5f68b3079

Game JS/CSS and seven compressed packs retain their previous hashes. No model, gameplay script, multiplayer integration, challenge script or analytics addition is included.
