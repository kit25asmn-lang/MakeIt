# MakeIt 3D Studio Floating Garment Assets (`public/models/`)

The MakeIt 3D Clothing Customizer (`src/components/FitVisualizer3D.jsx` + `src/utils/glbGarmentLoader.js`) supports both built-in sculpted studio garments and production cloth-simulated binary glTF 2.0 (`.glb`) garments exported from **CLO3D**, **Marvelous Designer**, or **Blender**.

## 1. Dropping in Licensed Production `.glb` Garments

Place your `.glb` garment files in `public/models/` and set their paths in `public/models/manifest.json`:

```json
{
  "models": {
    "hoodie": "/models/hoodie.glb",
    "tshirt": "/models/tshirt.glb",
    "jersey": "/models/jersey.glb"
  }
}
```

You can also test any `.glb` or `.gltf` file live in the browser without editing code by clicking **Import .GLB** or dragging and dropping the `.glb` onto the 3D Studio stage.

## 2. Authoring Specification for External `.glb` Garments

- **Scale & Orientation:** Export in **meters**, **Y-up**, facing **+Z** (floating ghost-mannequin pose, no human mannequin limbs). The loader auto-normalizes pivot and scale (`~0.90 m` height for hoodies, `~0.68 m` for tees/jerseys).
- **Geometry Budget:** `25,000` to `75,000` triangles per garment (`< 3 MB` compressed with Draco or Meshopt) for fast 60 FPS mobile WebGL performance.
- **UV Mapping:** Clean, non-overlapping `TEXCOORD_0` (`0..1`) islands across Front Torso, Back Torso, Left Sleeve, Right Sleeve, Hood, and Kangaroo Pocket, with baked normal/AO maps (`<= 2048x2048` WebP or KTX2).
- **Material Name Contract:** Name materials clearly so live colorway dyeing and PBR cotton/rib textures bind automatically:
  - `Fabric` (or `Body`, `Fleece`, `Cotton`, `Hoodie`, `TShirt`, `Jersey`) — primary garment body, hood, sleeves, pocket
  - `Ribbing` (or `Rib`, `Cuff`, `Waistband`, `Collar`) — 2x2 ribbed cuffs, hem, and collar
  - `Drawstring` (or `Cord`, `Lace`) — hoodie cords
  - `Hardware` (or `Metal`, `Grommet`, `Aglet`) — eyelets and cord tips
  - `Inner` (or `Lining`, `Interior`) — recessed hood/neck interior
- **Variants (Optional):** `KHR_materials_variants` is detected automatically and surfaced as variant buttons below the 3D viewport.
- **Optimization Command:** Keep configurable material slots distinct when optimizing:
  ```bash
  gltf-transform optimize input.glb output.glb --compress meshopt --palette false --join false
  ```
