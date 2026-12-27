"""Published reference data for the preliminary circuit worksheet.

Ampacity values are from Polycab Optima+ LF FR copper house-wire product data,
quoted for two loaded conductors at 40 C. They apply to that product and the
stated installation conditions, not to every cable or installation.
"""

MCB_RATINGS_A = (6, 10, 16, 20, 25, 32, 40, 50, 63)

CABLE_REFERENCE = (
    {"size_mm2": 0.75, "conduit": 7.0, "clipped_direct": 7.5, "resistance_ohm_km": 26.0},
    {"size_mm2": 1.0, "conduit": 11.6, "clipped_direct": 12.6, "resistance_ohm_km": 18.1},
    {"size_mm2": 1.5, "conduit": 14.7, "clipped_direct": 16.8, "resistance_ohm_km": 12.1},
    {"size_mm2": 2.5, "conduit": 20.0, "clipped_direct": 23.1, "resistance_ohm_km": 7.41},
    {"size_mm2": 4.0, "conduit": 26.0, "clipped_direct": 29.0, "resistance_ohm_km": 4.95},
    {"size_mm2": 6.0, "conduit": 31.0, "clipped_direct": 37.0, "resistance_ohm_km": 3.30},
)

CABLE_REFERENCE_URL = "https://polycab.com/wires/polycaboptima-plus/c"
