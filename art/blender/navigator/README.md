# The sounding master — captain domain

The [approved study](https://github.com/521ox/cloud-leviathan/issues/18#issuecomment-7815271438) is the source of `costume.py`. The production version keeps its patterns, folds, gauge, fitted compass and seeded locks, reducing curve sections and small strands for the web. No reference images enter the model.

## Source and redistribution

Only these three files are external. MakeHuman Team / MPFB2, revision `232321450cb8f1090efb30dd70465c6749dc94d6`; hashes below are Git blob IDs:

- [hm08 base.obj](https://github.com/makehumancommunity/mpfb2/blob/232321450cb8f1090efb30dd70465c6749dc94d6/src/mpfb/data/3dobjs/base.obj) `d26635e9326e3cca30778fd7b9c00062b03cce09`. Header: “This asset was explicitly released as CC0 in september 2020.” Listed holders: Data Collection AB, Joel Palmius, Jonas Hauquier. The head, neck and gloved hands use `body`; the trousers use the connected `helper-tights` section.
- [caucasian-male-old.target.gz](https://github.com/makehumancommunity/mpfb2/blob/232321450cb8f1090efb30dd70465c6749dc94d6/src/mpfb/data/targets/macrodetails/caucasian-male-old.target.gz) `f14d7c89660d73c12758623634c4d4f9d0160fb2`, weight 0.54.
- [caucasian-male-young.target.gz](https://github.com/makehumancommunity/mpfb2/blob/232321450cb8f1090efb30dd70465c6749dc94d6/src/mpfb/data/targets/macrodetails/caucasian-male-young.target.gz) `a422546d7026c93e17f04679249f5c7e2d3b7800`, weight 0.46.

[MPFB2 LICENSE §§B–D](https://github.com/makehumancommunity/mpfb2/blob/232321450cb8f1090efb30dd70465c6749dc94d6/LICENSE.md) includes “The base mesh and proxies” and “Targets and modifiers”: “These assets have been released under CC0 1.0 Universal.” No separately GPL-licensed MPFB program logic is used. [CC0 deed](https://creativecommons.org/publicdomain/zero/1.0/): “You can copy, modify, distribute and perform the work, even for commercial purposes, all without asking permission.” This covers modified meshes, public source and GLB distribution, and commercial web games. [Legal text §§2–4](https://github.com/makehumancommunity/mpfb2/blob/232321450cb8f1090efb30dd70465c6749dc94d6/LICENSE.ASSETS.md): waiver to the extent permitted by law, fallback license, no warranty or grant of patent, trademark or third-party rights. No endorsement implied. CC0 here applies to the specified inputs only.

Costume, shaders and animation are project work. [Original project curves](https://github.com/521ox/cloud-leviathan/blob/7e000da/art/blender/captain_rig.py) are adapted in `../captain_rig.py`; no imported motion data. Animation stays in place. `Idle`, `Walk`, `Run`, `Jump` and `Ride` are sampled at 30 Hz. The `Navigator` skeleton drives `SoundingMaster`; `coat_tails`, `hem_l/r` and `skirt_l/r` separate trailing lift from thigh clearance. The two `grip_l/r` palm targets sit at X ±0.228 m, Y 2.06 m, Z 0 on the fortress trolley bar in glTF space.

## Build and check

From the project root after `npm ci`, set `BLENDER_BIN` to Blender 4.5 LTS. `npm run assets -- --domain captain` evaluates the centimetre sculpt, reduces panels, allocates extra head UV density, then bakes albedo, roughness, metallic, tangent normal and occlusion with CPU Cycles. Tiny hardware and hair reuse baked swatches. The receiver converts to metres, +Y up and −Z forward on glTF export. `npm run assets -- --domain captain --rig-only` reuses the local ignored `art/bakes/captain/tailored.blend` and maps after rig edits. Rebuild fully after changing geometry or materials.

The 2048 tier is for high-detail desktop walking. Touch and compatibility walking use 1024. Wide sailing uses 192; zoomed sailing above eco uses 1024. The shared shelf retains the bound level until replacement. Deck changes replace the trolley independently. `node --test test/assets.test.mjs test/captain.test.mjs` checks the shipped clips, grip alignment, joint order, textures, compression and domain isolation.

When integrating an independently rebuilt fortress that still contains the old captain, take that revision's three fortress GLBs together, then run `node art/pipeline/detach-captain.mjs`. This prunes the old subtree and its animation, keeps the trolley and shared textures, and repacks existing quantized geometry. It skips already detached files. Normal fortress builds omit the actor at source.
