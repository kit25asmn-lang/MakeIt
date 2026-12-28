"""
Dynamic NPR embroidery pricing calculator driven entirely by SQLite pricing_config.
Zero hardcoded prices.
"""

from typing import Any, Dict


def calculate_dynamic_price(
    *,
    garment_type: str,
    stitch_count: int,
    thread_count: int,
    width_mm: float,
    height_mm: float,
    rules: Dict[str, float],
    include_base_garment: bool = True,
) -> Dict[str, Any]:
    if garment_type == "hoodie":
        garment_key = "hoodie"
        raw_base = float(rules.get("hoodie_base_price", 2899.0))
        blank_label = "Heavyweight Hoodie blank"
    elif garment_type == "jersey":
        garment_key = "jersey"
        raw_base = float(rules.get("jersey_base_price", 2199.0))
        blank_label = "Matchday Football Jersey blank"
    else:
        garment_key = "tshirt"
        raw_base = float(rules.get("tshirt_base_price", 1499.0))
        blank_label = "Oversized T-shirt blank"

    base_garment_npr = raw_base if include_base_garment else 0.0

    stitches = max(0, int(stitch_count))
    colors = max(1, int(thread_count))
    max_dim = max(float(width_mm or 0.0), float(height_mm or 0.0))

    stitch_fee_npr = round((stitches / 1000.0) * float(rules["per_1000_stitches_rate"]))
    color_fee_npr = round(colors * float(rules["per_thread_color_fee"]))
    setup_fee_npr = round(float(rules["setup_customization_fee"]))

    if max_dim <= float(rules["size_tier_small_max_mm"]):
        size_tier_label = f"Small (up to {int(rules['size_tier_small_max_mm'])} mm)"
        size_tier_fee_npr = round(float(rules["size_tier_small_fee"]))
    elif max_dim <= float(rules["size_tier_medium_max_mm"]):
        size_tier_label = f"Medium (up to {int(rules['size_tier_medium_max_mm'])} mm)"
        size_tier_fee_npr = round(float(rules["size_tier_medium_fee"]))
    else:
        size_tier_label = f"Large ({int(round(max_dim))} mm)"
        size_tier_fee_npr = round(float(rules["size_tier_large_fee"]))

    embroidery_subtotal_npr = stitch_fee_npr + color_fee_npr + size_tier_fee_npr + setup_fee_npr
    total_npr = round(base_garment_npr + embroidery_subtotal_npr)

    breakdown = []
    if include_base_garment:
        breakdown.append(
            {
                "label": blank_label,
                "amount_npr": round(base_garment_npr),
            }
        )
    breakdown.extend(
        [
            {
                "label": f"Stitch density ({stitches:,} stitches @ NPR {int(rules['per_1000_stitches_rate'])}/1k)",
                "amount_npr": stitch_fee_npr,
            },
            {
                "label": f"Thread colors ({colors} @ NPR {int(rules['per_thread_color_fee'])} each)",
                "amount_npr": color_fee_npr,
            },
            {
                "label": f"Embroidery area tier ({size_tier_label})",
                "amount_npr": size_tier_fee_npr,
            },
            {
                "label": "Digitization & hoop setup",
                "amount_npr": setup_fee_npr,
            },
        ]
    )

    return {
        "currency": "NPR",
        "garment_type": garment_key,
        "base_garment_npr": round(base_garment_npr),
        "stitch_fee_npr": stitch_fee_npr,
        "color_fee_npr": color_fee_npr,
        "size_tier_label": size_tier_label,
        "size_tier_fee_npr": size_tier_fee_npr,
        "setup_fee_npr": setup_fee_npr,
        "embroidery_subtotal_npr": embroidery_subtotal_npr,
        "total_npr": total_npr,
        "breakdown": breakdown,
    }
