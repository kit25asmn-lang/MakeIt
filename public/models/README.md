# MakeIt 3D Studio Mannequin & Garment Assets

`makeit-studio-mannequin.glb` is loaded automatically by `src/components/FitVisualizer3D.jsx` via Three.js `GLTFLoader`.

## Regenerating the Sculpted Studio GLB
Run from the project root:
```powershell
backend\.venv\Scripts\python.exe scripts\build_studio_glb.py
```

## Replacing with a Custom Blender / Sketchfab `.glb`
You can drop in any custom binary glTF 2.0 model at `public/models/makeit-studio-mannequin.glb` (aligned Y-up, floor at `y = 0`, standing height ~`1.76 m`, facing `+Z`) using these mesh names:

| Mesh Name | Role & Material |
| :--- | :--- |
| `Mannequin_Body` | Matte clay / studio-resin mannequin head, neck, torso core, arms & hands |
| `Pants` | Relaxed streetwear trousers (heavyweight matte twill) |
| `Sneakers_Sole` | Contoured vulcanized rubber outsole |
| `Sneakers_Upper` | Matte tumbled-leather sneaker upper |
| `Oversized_Tee` | 280 GSM oversized boxy T-shirt (receives projected embroidery decals) |
| `Tee_Collar` | Heavyweight ribbed crewneck collar |
| `Heavyweight_Hoodie` | 440 GSM draped hoodie body, sleeves & hood (receives projected embroidery decals) |
| `Hoodie_Pocket` | Curved kangaroo pocket |
| `Hoodie_Rib` | Ribbed waist hem & sleeve cuffs |
| `Hoodie_Drawstrings` | Braided cotton drawstrings |
| `Hoodie_Aglets` | Brushed metallic drawstring aglets |

Embroidery placements (`left-chest`, `center-chest`, `back-print`) are projected directly onto `Oversized_Tee` and `Heavyweight_Hoodie` using `DecalGeometry`, so custom replacement meshes receive crisp raised-thread embroidery automatically.
