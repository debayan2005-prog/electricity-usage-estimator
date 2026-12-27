"""Reference ratings for the preliminary household wiring worksheet.

Ampacity values are the approximate single-core copper house-wire ratings
published by APAR for PVC-insulated wire enclosed in conduit near 40 C.
They are reference values, not a substitute for the selected cable's datasheet.
"""

MCB_RATINGS_A = (6, 10, 16, 20, 25, 32, 40, 50, 63)
FUSE_RATINGS_A = (6, 10, 16, 20, 25, 32, 40, 50, 63)

CABLE_REFERENCE = (
    {"size_mm2": 1.0, "conduit": 11.0},
    {"size_mm2": 1.5, "conduit": 14.0},
    {"size_mm2": 2.5, "conduit": 19.0},
    {"size_mm2": 4.0, "conduit": 26.0},
    {"size_mm2": 6.0, "conduit": 34.0},
    {"size_mm2": 10.0, "conduit": 46.0},
    {"size_mm2": 16.0, "conduit": 61.0},
)

CABLE_REFERENCE_URL = "https://aparwiresandcables.com/resources/house-wire-current-rating-chart/"
