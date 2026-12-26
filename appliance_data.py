"""Common household appliance variants and typical rated input power in watts."""

APPLIANCE_CATALOG = {
    "Fan": {
        "Regular induction ceiling fan": 75,
        "BLDC ceiling fan": 30,
        "Exhaust fan": 40,
        "Pedestal fan": 55,
        "Custom wattage": None,
    },
    "Light": {
        "LED bulb - 9 W": 9,
        "LED bulb - 12 W": 12,
        "LED bulb - 15 W": 15,
        "Tube light - 20 W LED": 20,
        "Tube light - 40 W fluorescent": 40,
        "Custom wattage": None,
    },
    "Refrigerator": {
        "Small / single-door": 150,
        "Double-door frost-free": 250,
        "Large refrigerator": 350,
        "Custom wattage": None,
    },
    "Television": {
        "32-inch LED TV": 50,
        "43-inch LED TV": 80,
        "55-inch LED TV": 120,
        "Custom wattage": None,
    },
    "Air conditioner": {
        "1 ton inverter AC": 900,
        "1 ton non-inverter AC": 1200,
        "1.5 ton inverter AC": 1400,
        "1.5 ton non-inverter AC": 1800,
        "2 ton inverter AC": 1800,
        "2 ton non-inverter AC": 2300,
        "Custom wattage": None,
    },
    "Washing machine": {
        "Semi-automatic": 400,
        "Top-load automatic": 500,
        "Front-load (heater may increase demand)": 2000,
        "Custom wattage": None,
    },
    "Computer": {
        "Laptop charger": 65,
        "Desktop computer": 250,
        "Custom wattage": None,
    },
    "Water heater / geyser": {
        "Small geyser": 2000,
        "Standard geyser": 3000,
        "Custom wattage": None,
    },
    "Water pump": {
        "0.5 HP pump": 375,
        "1 HP pump": 750,
        "1.5 HP pump": 1125,
        "Custom wattage": None,
    },
    "Kitchen appliance": {
        "Microwave oven": 1200,
        "Induction cooktop": 1800,
        "Electric kettle": 1500,
        "Rice cooker": 700,
        "Custom wattage": None,
    },
    "Iron": {
        "Dry iron": 1000,
        "Steam iron": 1800,
        "Custom wattage": None,
    },
    "Other appliance": {"Custom wattage": None},
}
