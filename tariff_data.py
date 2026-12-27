"""India-wide utility names and domestic fixed-charge estimate rules.

Tariff amounts are based on the CEA March 2026 tariff compilation. Effective
dates and customer conditions differ by State/UT. This module implements a
standard domestic estimate; it is not a complete bill simulator.
"""

from math import ceil

TARIFF_SOURCE = "CEA, Tariff and Duty of Electricity Supply in India, March 2026"
TARIFF_SOURCE_URL = "https://cea.nic.in/fs___a/tariff-and-duty-of-electricity-supply-in-india-march-2026/?lang=en"

DISTRIBUTION_COMPANIES = {
    "Andaman and Nicobar Islands": ["Electricity Department, Andaman and Nicobar Islands"],
    "Andhra Pradesh": [
        "APCPDCL - Andhra Pradesh Central Power Distribution Company",
        "APEPDCL - Andhra Pradesh Eastern Power Distribution Company",
        "APSPDCL - Andhra Pradesh Southern Power Distribution Company",
    ],
    "Arunachal Pradesh": ["APDoP - Arunachal Pradesh Department of Power"],
    "Assam": ["APDCL - Assam Power Distribution Company"],
    "Bihar": ["NBPDCL - North Bihar Power Distribution Company", "SBPDCL - South Bihar Power Distribution Company"],
    "Chandigarh": ["Chandigarh Electricity Department"],
    "Chhattisgarh": ["CSPDCL - Chhattisgarh State Power Distribution Company"],
    "Dadra and Nagar Haveli and Daman and Diu": ["DNHDDPDCL - DNH and DD Power Distribution Corporation"],
    "Delhi": ["BRPL - BSES Rajdhani", "BYPL - BSES Yamuna", "TPDDL - Tata Power Delhi", "NDMC - New Delhi Municipal Council"],
    "Goa": ["Electricity Department, Goa"],
    "Gujarat": [
        "DGVCL - Dakshin Gujarat Vij Company",
        "MGVCL - Madhya Gujarat Vij Company",
        "PGVCL - Paschim Gujarat Vij Company",
        "UGVCL - Uttar Gujarat Vij Company",
        "Torrent Power - Ahmedabad",
        "Torrent Power - Surat",
    ],
    "Haryana": ["DHBVN - Dakshin Haryana Bijli Vitran Nigam", "UHBVN - Uttar Haryana Bijli Vitran Nigam"],
    "Himachal Pradesh": ["HPSEBL - Himachal Pradesh State Electricity Board"],
    "Jammu and Kashmir": ["JPDCL - Jammu Power Distribution Corporation", "KPDCL - Kashmir Power Distribution Corporation"],
    "Jharkhand": ["JBVNL - Jharkhand Bijli Vitran Nigam", "DVC - Damodar Valley Corporation"],
    "Karnataka": ["BESCOM", "CESC Mysuru", "GESCOM", "HESCOM", "MESCOM"],
    "Kerala": ["KSEB - Kerala State Electricity Board"],
    "Ladakh": ["Power Development Department, Ladakh"],
    "Lakshadweep": ["Electricity Department, Lakshadweep"],
    "Madhya Pradesh": ["Madhya Pradesh Poorv Kshetra Vidyut Vitaran Company", "Madhya Pradesh Madhya Kshetra Vidyut Vitaran Company", "Madhya Pradesh Paschim Kshetra Vidyut Vitaran Company"],
    "Maharashtra": ["MSEDCL", "Adani Electricity Mumbai", "Tata Power Mumbai", "BEST Undertaking Mumbai"],
    "Manipur": ["MSPDCL - Manipur State Power Distribution Company"],
    "Meghalaya": ["MePDCL - Meghalaya Power Distribution Corporation"],
    "Mizoram": ["Power and Electricity Department, Mizoram"],
    "Nagaland": ["Department of Power, Nagaland"],
    "Odisha": ["TPCODL", "TPNODL", "TPSODL", "TPWODL"],
    "Puducherry": ["Electricity Department, Puducherry"],
    "Punjab": ["PSPCL - Punjab State Power Corporation"],
    "Rajasthan": ["JVVNL", "AVVNL", "JdVVNL"],
    "Sikkim": ["Energy and Power Department, Sikkim"],
    "Tamil Nadu": ["TNPDCL - Tamil Nadu Power Distribution Corporation"],
    "Telangana": ["TGSPDCL - Telangana Southern Power Distribution Company", "TGNPDCL - Telangana Northern Power Distribution Company"],
    "Tripura": ["TSECL - Tripura State Electricity Corporation"],
    "Uttar Pradesh": ["DVVNL", "MVVNL", "PVVNL", "PuVVNL", "KESCO", "NPCL - Noida Power Company"],
    "Uttarakhand": ["UPCL - Uttarakhand Power Corporation"],
    "West Bengal": ["WBSEDCL", "CESC", "India Power Corporation"],
}


def estimate_fixed_charge(
    state: str,
    company: str,
    load_kw: float,
    monthly_kwh: float,
    area: str,
    phase: str,
) -> tuple[float, str]:
    """Return an estimated monthly domestic fixed charge and its rule label."""
    load = max(0.0, load_kw)
    units = max(0.0, monthly_kwh)
    is_three_phase = phase == "Three phase"
    is_rural = area == "Rural"

    if state in {"Andaman and Nicobar Islands", "Chandigarh", "Puducherry"}:
        rate = {"Andaman and Nicobar Islands": 30, "Chandigarh": 30, "Puducherry": 35}[state]
        return rate * load, f"₹{rate}/kW/month × sanctioned load"
    if state == "Andhra Pradesh":
        return 10 * load, "₹10/kW/month × sanctioned load"
    if state == "Arunachal Pradesh":
        return 0.0, "No domestic monthly fixed charge listed"
    if state == "Assam":
        return 70 * load, "₹70/kW/month × sanctioned load"
    if state == "Bihar":
        rate = 40 if is_rural else 80
        return rate * load, f"Domestic {'rural' if is_rural else 'urban'}: ₹{rate}/kW/month"
    if state == "Chhattisgarh":
        rate = 20 if load <= 5 else 30 if load <= 10 else 40
        return rate * load, f"Domestic load band: ₹{rate}/kW/month"
    if state == "Dadra and Nagar Haveli and Daman and Diu":
        return 10 * load, "₹10/kW/month × sanctioned load"
    if state == "Delhi":
        rate = 20 if load <= 2 else 50 if load <= 5 else 100 if load <= 15 else 200 if load <= 25 else 250
        return rate * load, f"Domestic sanctioned-load band: ₹{rate}/kW/month"
    if state == "Goa":
        return 25 * load, "Standard domestic: ₹25/kW/month"
    if state == "Gujarat":
        # Standard residential monthly fixed charge is grouped by connected load.
        amount = 15 if load <= 2 else 25 if load <= 4 else 45 if load <= 6 else 70
        return amount, f"Residential connected-load band: ₹{amount}/month"
    if state == "Haryana":
        if load <= 2 or (load <= 5 and units <= 300):
            return 0.0, "Domestic category: no fixed charge for this load/usage band"
        rate = 50 if load <= 5 else 75
        return rate * load, f"Domestic load band: ₹{rate}/kW/month"
    if state == "Himachal Pradesh":
        return (55.0 if units <= 60 else 85.0), "Domestic monthly fixed charge by lifeline/standard category"
    if state == "Jammu and Kashmir":
        return 8 * load, "Metered domestic: ₹8/kW/month"
    if state == "Jharkhand":
        amount = 75 if is_rural else 100
        return amount, f"Domestic {'rural' if is_rural else 'urban'}: ₹{amount}/connection/month"
    if state == "Karnataka":
        return 145 * load, "₹145/kW/month of sanctioned load"
    if state == "Kerala":
        if units <= 40:
            return 0.0, "BPL low-usage domestic category"
        if units <= 50:
            amount = 50 if not is_three_phase else 130
        elif units <= 100:
            amount = 85 if not is_three_phase else 175
        elif units <= 150:
            amount = 105 if not is_three_phase else 205
        elif units <= 200:
            amount = 140 if not is_three_phase else 215
        elif units <= 250:
            amount = 160 if not is_three_phase else 235
        else:
            amount = 220 if units <= 300 else 240 if units <= 350 else 260 if units <= 400 else 285 if units <= 500 else 310
            if is_three_phase and units <= 300:
                amount = 240
        return float(amount), f"Domestic usage/phase band: ₹{amount}/month"
    if state == "Ladakh":
        return 12 * load, "Metered domestic: ₹12/kW/month"
    if state == "Lakshadweep":
        return 25 * load, "Standard domestic: ₹25/kW/month"
    if state == "Madhya Pradesh":
        amount = (62 if is_rural else 76) if units <= 50 else (100 if is_rural else 129) if units <= 150 else 28 * ceil(load * 10) / 10
        return float(amount), f"Domestic {'rural' if is_rural else 'urban'} usage/load band"
    if state == "Maharashtra":
        if company == "BEST Undertaking Mumbai":
            amount = 90 if units <= 100 else 135 if units <= 500 else 160
            return float(amount), f"BEST residential usage band: ₹{amount}/month"
        if company == "Adani Electricity Mumbai":
            amount = 90 if units <= 100 else 135 if units <= 300 else 160
            if is_three_phase:
                amount = max(amount, 160)
            if load > 10:
                amount += 250 * ceil((load - 10) / 10)
            return float(amount), "Adani residential usage/phase/load rule"
        if company == "Tata Power Mumbai":
            amount = 90 if units <= 100 else 135 if units <= 300 else 160
            if is_three_phase:
                amount = max(amount, 160)
            if load > 10:
                amount += 250 * ceil((load - 10) / 10)
            return float(amount), "Tata Power residential usage/phase/load rule"
        return (430.0 if is_three_phase else 130.0), "MSEDCL residential: single/three-phase connection charge"
    if state == "Manipur":
        return 65 * load, "Domestic: ₹65/kW/month of contracted load"
    if state == "Meghalaya":
        return 90 * load, "Domestic LT: ₹90/kVA/month (kW used as estimate)"
    if state == "Mizoram":
        return 50 * load, "Domestic LT: ₹50/kW/month"
    if state == "Nagaland":
        return 0.0, "No separate domestic fixed charge listed"
    if state == "Odisha":
        return 20 * max(1, ceil(load)), "Domestic: ₹20/month per kW or part thereof"
    if state == "Punjab":
        rate = 50 if load <= 2 else 75 if load <= 7 else 110 if load <= 20 else 130
        return rate * load, f"Domestic sanctioned-load band: ₹{rate}/kW-month equivalent"
    if state == "Rajasthan":
        amount = 150 if units <= 150 else 300 if units <= 300 else 500 if units <= 500 else 800
        return float(amount), f"General domestic consumption band: ₹{amount}/month"
    if state == "Sikkim":
        amount = 200 if is_three_phase else 50
        return float(amount), f"Domestic monthly minimum: ₹{amount} for {'three' if is_three_phase else 'single'} phase"
    if state == "Tamil Nadu":
        return 0.0, "Domestic LT fixed charge: ₹0/kW/month"
    if state == "Telangana":
        return 10 * load, "Domestic LT: ₹10/kW/month"
    if state == "Tripura":
        rate = 70 if load > 4 and is_three_phase else 16
        return rate * load, f"Domestic sanctioned-load band: ₹{rate}/kW/month"
    if state == "Uttarakhand":
        rate = 75 if load <= 1 else 85 if load <= 4 else 100
        return rate * load, f"Domestic sanctioned-load band: ₹{rate}/kW/month"
    if state == "Uttar Pradesh":
        rate = 90 if is_rural else 110
        return rate * load, f"Standard domestic {'rural' if is_rural else 'urban'}: ₹{rate}/kW/month"
    if state == "West Bengal":
        return 30 * load, "Standard domestic estimate: ₹30/kVA/month (kW used as estimate)"

    return 0.0, "No tariff rule found; fixed charge assumed ₹0"
