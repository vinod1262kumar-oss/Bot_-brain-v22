# Bot_ brain — Blender & MCP 3D Asset Workflow

This document defines the offline/workstation Blender 3D creation workflow, Blender MCP setup, security boundaries, and GLB-to-Three.js integration standards for **Bot_ brain**.

---

## 1. Environment & Platform Architecture (Important)

- **Blender runs on your desktop or private remote workstation** (Windows, macOS, or desktop Linux with OpenGL/Metal/Vulkan graphics drivers).
- **Android devices and Google AI Studio do NOT directly host or run Blender** or Blender desktop add-ons.
- Blender MCP bridges your **local MCP client** (for example, Claude Desktop, Cursor, or VS Code on the same workstation) with **Blender running locally** on that workstation.
- Finished assets are exported from Blender as `.glb` (binary glTF 2.0) files and placed inside the Bot_ brain repository under `public/assets/models/` so Three.js loads them in desktop and Android mobile browsers.

---

## 2. Blender MCP Repository & Prerequisites

- **Official Repository:** <https://github.com/ahujasid/mcp-for-blender>

### Workstation Prerequisites

Before running Blender MCP, manually install the following on your **desktop or remote workstation** (not inside the Google AI Studio browser container):

1. **Blender** (supported desktop version — Blender 3.6 LTS or Blender 4.x recommended).
2. **Python 3.10+** (bundled/system Python compatible with `uv`).
3. **`uv` / `uvx`** CLI tool (<https://docs.astral.sh/uv/>) to execute MCP servers cleanly in isolated environments.
4. **An MCP-compatible desktop AI/editor client** (optional if automating scene creation via MCP).

### Setup Command

On your workstation terminal, run:

```bash
uvx mcp-for-blender setup
```

Then complete the Blender add-on pairing:

1. Download or locate `addon.py` from <https://github.com/ahujasid/mcp-for-blender>.
2. Open Blender on your workstation and go to **Edit → Preferences → Add-ons → Install...** and select `addon.py`.
3. Enable the **Interface: Blender MCP** add-on checkbox.
4. Open the **3D Viewport Sidebar (`N` key) → BlenderMCP** tab and start the local server when actively authoring scenes.

---

## 3. Security Rules for Blender MCP

- **Localhost Only (`127.0.0.1`):** The Blender MCP socket is an unauthenticated local development bridge. Never bind the socket to `0.0.0.0`, never expose the port through public tunnels, port-forwarding, or cloud firewalls, and never run it on untrusted shared networks.
- **Stop Server When Idle:** Stop the Blender MCP listener inside Blender when you finish a modeling/rigging session.
- **No Unverified Scripts:** Inspect any generated Blender Python (`bpy`) scripts before executing them on production `.blend` files, and always keep versioned `.blend` backups outside the web build directory.

---

## 4. Bot_ brain 3D Character & Arena Asset Targets

All existing playable heroes and the Ancient Coliseum must preserve their approved visual designs, reference colors, weapons, and the **strictly 200 HP** gameplay invariant:

### Playable Heroes (10 Official IDs)

Export files using exact kebab-case IDs matching `src/lib/characters.ts`:

| Hero ID | Display Name | Signature Gear / Visual Anchors | Target File Path |
| --- | --- | --- | --- |
| `shri-ram` | Shri Ram Ji | Saffron-gold dhoti, topknot + mukut, Kodanda bow & quiver | `public/assets/models/heroes/shri-ram.glb` |
| `shri-krishna` | Shri Krishna Ji | Cerulean skin, yellow Pitambari, peacock feather, Sudarshana Chakra & flute | `public/assets/models/heroes/shri-krishna.glb` |
| `hanuman` | Hanuman Ji | Red/gold dhoti, Vanara features & tail, golden Gada mace | `public/assets/models/heroes/hanuman.glb` |
| `lakshmana` | Lakshmana Ji | Emerald-green & gold dhoti, topknot + crown, bow & quiver | `public/assets/models/heroes/lakshmana.glb` |
| `arjuna` | Arjuna | White & royal-blue attire, slender crown, Gandiva bow & quiver | `public/assets/models/heroes/arjuna.glb` |
| `bhima` | Bhima | Muscular build, cobalt-blue & gold dhoti, heavy golden Gada | `public/assets/models/heroes/bhima.glb` |
| `karna` | Karna | Golden Kavach chestplate armor, crimson cape, Vijaya bow | `public/assets/models/heroes/karna.glb` |
| `bhishma` | Bhishma | Silver-white & ice-blue armor, white hair & beard, divine bow | `public/assets/models/heroes/bhishma.glb` |
| `ghatotkacha` | Ghatotkacha | Broad Rakshasa build, slate-lavender skin, purple armor, Gada | `public/assets/models/heroes/ghatotkacha.glb` |
| `ravana` | Ravana | Triple golden crown, crimson-black & gold robes, Chandrahas sword | `public/assets/models/heroes/ravana.glb` |

> **Preservation Rule:** Do **not** create playable models or unlock workflows for the 10 `COMING SOON` future slots (`FUTURE_CHARACTER_SLOTS` in `src/lib/characters.ts`).

### Coliseum Arena Asset (Optional `.glb` Upgrade)

- `public/assets/models/arenas/coliseum.glb` — Must preserve the circular sandstone fighting platform, concentric floor rings and winged emblem, red upper canopy, red and blue banners, arched gates, guardian statues, and brazier locations matching `src/lib/arena3d/coliseumScene.ts`.

---

## 5. Blender Rigging, Naming & `.glb` Export Checklist

To ensure exported `.glb` models drop cleanly into Bot_ brain's Three.js pipeline on both desktop and Android mobile browsers:

1. **Scale & Origin:**
   - Work in metric units (`1 unit = 1 meter`).
   - Normalize standard hero height to **~1.80m – 1.95m** (hero-specific scale variations like Bhima/Ghatotkacha can remain baked cleanly or scaled uniformly).
   - Place the armature/mesh root origin `(0, 0, 0)` at **bottom-center between the feet** so models stand flush on `y = 0.19` (Character Pedestal) and `y = 0` (Arena floor).
   - Face characters forward along **`+Z`** in Blender export orientation (`+Y Up` enabled).

2. **Mobile-Friendly Geometry & Materials:**
   - Keep hero triangle count between **8,000 and 25,000 triangles** for smooth mobile WebGL FPS.
   - Minimize material slots (`1–4` PBR `Principled BSDF` materials per character) to reduce GPU draw calls.
   - Pack textures (`512×512` or `1024×1024` WebP/PNG/JPEG) inside the `.glb`. Keep albedo/color maps in **sRGB** and roughness/metallic/normal maps in **Non-Color (linear)** space.
   - Apply transforms (`Ctrl+A → All Transforms`) before rigging and exporting.

3. **Required Skeletal Animation Clips (`CharacterAnimState`):**
   Name NLA Tracks / Actions in Blender to match `src/lib/arena3d/characterRig3d.ts`:
   - `idle` (looping)
   - `walk` (looping)
   - `run` (looping)
   - `intro` (one-shot)
   - `attack_basic` (one-shot)
   - `attack_super` (one-shot)
   - `jump` (one-shot or airborne hold)
   - `defend` (looping guard stance)
   - `hit` (one-shot recoil)
   - `victory` (looping/celebration hold)
   - `defeat` (one-shot/fallen hold)

4. **Blender glTF 2.0 Export Settings (`File → Export → glTF 2.0 (.glb/.gltf)`):**
   - **Format:** `glTF Binary (.glb)`
   - **Include:** Selected Objects (Armature + Character Mesh), Custom Properties off unless needed
   - **Transform:** `+Y Up` checked
   - **Mesh:** Apply Modifiers checked, UVs, Normals, Tangents (if normal maps are used) checked
   - **Materials:** `Export` PBR
   - **Animation:** Export Animations & Skinning checked; Group by NLA Track checked; Sampling enabled if using IK constraints (`Bake` visual keying cleanly)
   - **Compression (Optional):** If enabling Draco compression, configure `DRACOLoader` in Three.js with matching decoder assets hosted locally under `public/`.

---

## 6. Three.js Integration Architecture in Bot_ brain

Bot_ brain already shares one unified 3D character builder across every view:
- `src/components/HeroStage3D.tsx` (Character Collection & Character Evolution pedestal with 360° orbit + animation pose preview)
- `src/components/Arena3DViewport.tsx` (Battle Intro, Live MOBA Gameplay, and Victory/Defeat screens)
- `src/lib/arena3d/characterRig3d.ts` (Currently procedural skeletal Three.js rigs)

When integrating exported `.glb` models in a future asset-integration phase:

1. **Same Model Everywhere Rule:** Update `buildArticulatedCharacter` (or an async GLB loader wrapper consumed by both `HeroStage3D.tsx` and `Arena3DViewport.tsx`) so **Collection, Evolution, Selection, Intro, Gameplay, and Victory/Defeat** always instantiate the exact same `.glb` asset per `heroId`.
2. **Safe Cloning & `AnimationMixer`:**
   - Cache the parsed `GLTF` scene/clips once per `heroId`, then clone using `SkeletonUtils.clone(gltf.scene)` from `three/examples/jsm/utils/SkeletonUtils.js` so skinned skeletons do not share bone state between scenes.
   - Drive clips through `THREE.AnimationMixer(root)` using delta time `dt` (`Math.min(dt, 0.05)`) and smooth `crossFadeTo(...)` transitions.
3. **Color Space & Lighting Compliance:**
   - `HeroStage3D.tsx` and `coliseumScene.ts` already configure `THREE.SRGBColorSpace`, `ACESFilmicToneMapping`, and `RoomEnvironment` PMREM reflections. Verify loaded albedo maps remain `THREE.SRGBColorSpace`.
4. **Graceful Procedural Fallback & Cleanup:**
   - If a `.glb` file fails to load or is absent, fall back cleanly to the procedural Three.js articulated rig (`buildArticulatedCharacter`) so no screen ever breaks.
   - Always call `.dispose()` on geometries, materials, textures, and `mixer.stopAllAction()` when switching heroes or unmounting components.
   - Never apply CSS `backdrop-filter` / `backdrop-blur` over an active WebGL `<canvas>`, and preserve existing software WebGL detection/pacing.
