"""FastAPI backend for the Vercel-hosted electricity estimator."""

import math
from io import BytesIO
from typing import Literal
from xml.sax.saxutils import escape

from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from appliance_data import APPLIANCE_CATALOG
from tariff_data import DISTRIBUTION_COMPANIES, TARIFF_SOURCE, TARIFF_SOURCE_URL, estimate_fixed_charge
from wiring_data import CABLE_REFERENCE, CABLE_REFERENCE_URL, MCB_RATINGS_A

app = FastAPI(title="India Electricity Estimator API", version="1.0.0")


class ApplianceInput(BaseModel):
    appliance: str
    variant: str
    watts: float = Field(ge=0, le=100000)
    quantity: int = Field(ge=1, le=1000)
    hours_per_day: float = Field(ge=0, le=24)
    counts_in_peak: bool = True


class ApplianceRequest(BaseModel):
    appliances: list[ApplianceInput] = Field(min_length=1, max_length=100)


class TariffSlab(BaseModel):
    upper_units: float | None = Field(default=None, gt=0, le=1000000)
    rate_rupees_per_unit: float = Field(ge=0, le=100000)


class BillRequest(ApplianceRequest):
    state: str
    company: str
    area: Literal["Urban", "Rural"]
    phase: Literal["Single phase", "Three phase"]
    rate: float | None = Field(default=None, ge=0, le=100000)
    tariff_slabs: list[TariffSlab] | None = Field(default=None, min_length=1, max_length=12)
    fixed_charge_override_rupees: float | None = Field(default=None, ge=0, le=10000000)
    other_charges_rupees: float = Field(default=0, ge=0, le=10000000)
    days_per_month: int = Field(default=30, ge=1, le=31)


class CircuitElement(BaseModel):
    room: str = Field(default="Room", min_length=1, max_length=40)
    circuit_name: str = Field(default="General circuit", min_length=1, max_length=40)
    appliance: str
    variant: str
    watts: float = Field(gt=0, le=100000)
    quantity: int = Field(ge=1, le=1000)
    route_length_m: float = Field(default=10, ge=1, le=500)


class HouseWiringRequest(BaseModel):
    run_name: str = Field(default="House wiring plan", min_length=1, max_length=80)
    elements: list[CircuitElement] = Field(min_length=1, max_length=40)
    voltage_v: float = Field(default=230, ge=200, le=250)
    power_factor: float = Field(default=0.9, ge=0.5, le=1)
    main_route_length_m: float = Field(default=15, ge=1, le=500)
    ampacity_correction_factor: float = Field(default=1, gt=0, le=1)


def summarize_load(appliances: list[ApplianceInput], days_per_month: int = 30) -> dict:
    connected_w = sum(item.watts * item.quantity for item in appliances)
    peak_w = sum(item.watts * item.quantity for item in appliances if item.counts_in_peak)
    monthly_kwh = sum(
        item.watts * item.quantity * item.hours_per_day * days_per_month / 1000
        for item in appliances
    )
    connected_kw = connected_w / 1000
    peak_kw = peak_w / 1000
    suggested_kw = math.ceil(peak_kw * 1.2 * 2) / 2 if peak_kw else 0.0
    power_factor = 0.9
    suggested_kva = suggested_kw / power_factor if suggested_kw else 0.0

    return {
        "connected_load_kw": round(connected_kw, 3),
        "peak_running_load_kw": round(peak_kw, 3),
        "suggested_connection_kw": round(suggested_kw, 2),
        "suggested_connection_kva": round(suggested_kva, 2),
        "assumed_power_factor": power_factor,
        "monthly_kwh": round(monthly_kwh, 2),
    }


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "India Electricity Estimator"}


@app.get("/api/config")
def get_config():
    return {
        "appliances": APPLIANCE_CATALOG,
        "distribution_companies": DISTRIBUTION_COMPANIES,
        "tariff_source": TARIFF_SOURCE,
        "tariff_source_url": TARIFF_SOURCE_URL,
        "tariff_data_snapshot": "March 2026",
        "fixed_charge_estimate_note": "Indicative state/utility estimate; verify the current tariff order, consumer category, connection load and bill-specific charges.",
        "power_factor": 0.9,
    }


@app.post("/api/estimate/load")
def estimate_load(request: ApplianceRequest):
    return summarize_load(request.appliances)


@app.post("/api/estimate/bill")
def estimate_bill(request: BillRequest):
    companies = DISTRIBUTION_COMPANIES.get(request.state)
    if companies is None:
        raise HTTPException(status_code=400, detail="Select a listed State or Union Territory.")
    if request.company not in companies:
        raise HTTPException(status_code=400, detail="Select a distribution company listed for this State or UT.")

    if request.tariff_slabs:
        previous_limit = 0.0
        for index, slab in enumerate(request.tariff_slabs):
            if slab.upper_units is None:
                if index != len(request.tariff_slabs) - 1:
                    raise HTTPException(status_code=400, detail="Only the final tariff slab can have no upper unit limit.")
                continue
            if slab.upper_units <= previous_limit:
                raise HTTPException(status_code=400, detail="Tariff slab upper limits must increase from one row to the next.")
            previous_limit = slab.upper_units
        if request.tariff_slabs[-1].upper_units is not None:
            raise HTTPException(status_code=400, detail="Set the final tariff slab upper limit to blank so it covers all remaining units.")
    elif request.rate is None:
        raise HTTPException(status_code=400, detail="Enter a flat rate or provide a complete tariff slab schedule.")

    summary = summarize_load(request.appliances, request.days_per_month)
    fixed_charge, fixed_rule = estimate_fixed_charge(
        state=request.state,
        company=request.company,
        load_kw=summary["suggested_connection_kw"],
        monthly_kwh=summary["monthly_kwh"],
        area=request.area,
        phase=request.phase,
    )
    slab_breakdown = []
    if request.tariff_slabs:
        energy_charge = 0.0
        lower_limit = 0.0
        for slab in request.tariff_slabs:
            upper_limit = slab.upper_units
            used_units = max(0.0, summary["monthly_kwh"] - lower_limit)
            if upper_limit is not None:
                used_units = min(used_units, upper_limit - lower_limit)
            slab_charge = used_units * slab.rate_rupees_per_unit
            slab_breakdown.append({
                "from_units": round(lower_limit, 2),
                "to_units": None if upper_limit is None else round(upper_limit, 2),
                "units_charged": round(used_units, 2),
                "rate_rupees_per_unit": slab.rate_rupees_per_unit,
                "charge_rupees": round(slab_charge, 2),
            })
            energy_charge += slab_charge
            if upper_limit is not None:
                lower_limit = upper_limit
        tariff_method = "Cumulative tariff slabs entered by user"
    else:
        energy_charge = summary["monthly_kwh"] * request.rate
        tariff_method = "Flat rate entered by user"

    if request.fixed_charge_override_rupees is None:
        fixed_charge_source = "CEA March 2026 fixed-charge estimate"
    else:
        fixed_charge = request.fixed_charge_override_rupees
        fixed_rule = "Fixed charge entered by user"
        fixed_charge_source = "User-entered bill value"
    return {
        **summary,
        "energy_rate_rupees_per_kwh": request.rate,
        "tariff_method": tariff_method,
        "slab_breakdown": slab_breakdown,
        "energy_charge_rupees": round(energy_charge, 2),
        "fixed_charge_rupees": round(fixed_charge, 2),
        "fixed_charge_rule": fixed_rule,
        "fixed_charge_source": fixed_charge_source,
        "tariff_source": TARIFF_SOURCE,
        "tariff_source_url": TARIFF_SOURCE_URL,
        "other_charges_rupees": round(request.other_charges_rupees, 2),
        "estimated_bill_rupees": round(energy_charge + fixed_charge + request.other_charges_rupees, 2),
    }


def size_branch(
    load_w: float,
    route_length_m: float,
    voltage_v: float,
    power_factor: float,
    ampacity_correction_factor: float = 1.0,
) -> dict:
    current = load_w / (voltage_v * power_factor)
    mcb = next((rating for rating in MCB_RATINGS_A if rating >= current), None)
    cable = next((
        row for row in CABLE_REFERENCE
        if mcb is not None and row["conduit"] * ampacity_correction_factor >= mcb and row["size_mm2"] >= 1.5
    ), None)
    if cable is None:
        return {
            "load_w": round(load_w, 1),
            "design_current_a": round(current, 2),
            "mcb_rating_a": mcb,
            "cable_size_mm2": None,
            "cable_reference_ampacity_a": None,
            "cable_derated_ampacity_a": None,
            "estimated_voltage_drop_percent": None,
        }

    resistance_ohm_km = 17.241 / cable["size_mm2"]
    # This is an upper-bound planning case: the circuit load is treated as if it
    # were all at the farthest entered point. It is not a route-segment model.
    voltage_drop_v = 2 * route_length_m * current * resistance_ohm_km / 1000
    return {
        "load_w": round(load_w, 1),
        "design_current_a": round(current, 2),
        "mcb_rating_a": mcb,
        "cable_size_mm2": cable["size_mm2"],
        "cable_reference_ampacity_a": cable["conduit"],
        "cable_derated_ampacity_a": round(cable["conduit"] * ampacity_correction_factor, 2),
        "estimated_voltage_drop_percent": round(voltage_drop_v / voltage_v * 100, 2),
    }


@app.post("/api/estimate/circuit")
def estimate_circuit(request: HouseWiringRequest):
    """Return grouped room/circuit branch and whole-house preliminary sizing."""
    grouped: dict[str, dict] = {}
    total_load_w = 0.0
    for element in request.elements:
        load_w = element.watts * element.quantity
        total_load_w += load_w
        circuit_name = element.circuit_name.strip()
        key = circuit_name.casefold()
        group = grouped.setdefault(key, {"circuit_name": circuit_name, "load_w": 0.0, "route_length_m": 0.0, "rooms": [], "items": []})
        group["load_w"] += load_w
        if element.room.strip() not in group["rooms"]:
            group["rooms"].append(element.room.strip())
        # Use the longest entered route in a grouped circuit for this rough drop estimate.
        group["route_length_m"] = max(group["route_length_m"], element.route_length_m)
        group["items"].append(f"{element.room.strip()}: {element.appliance} ({element.variant}), {element.quantity} x {element.watts:g} W")

    branches = []
    for group in grouped.values():
        result = size_branch(
            group["load_w"], group["route_length_m"], request.voltage_v,
            request.power_factor, request.ampacity_correction_factor,
        )
        result.update({
            "room": ", ".join(group["rooms"]),
            "circuit_name": group["circuit_name"],
            "elements_summary": "; ".join(group["items"]),
            "route_length_m": group["route_length_m"],
        })
        branches.append(result)

    main = size_branch(
        total_load_w, request.main_route_length_m, request.voltage_v,
        request.power_factor, request.ampacity_correction_factor,
    )
    return {
        "run_name": request.run_name.strip() or "House wiring plan",
        "branches": branches,
        "total_connected_load_w": round(total_load_w, 1),
        "total_connected_load_kw": round(total_load_w / 1000, 3),
        "main_route_length_m": request.main_route_length_m,
        "ampacity_correction_factor": request.ampacity_correction_factor,
        "main": main,
        "reference": "Approximate copper house-wire ampacity figures published by APAR for PVC-insulated wire in conduit near 40°C.",
        "reference_url": CABLE_REFERENCE_URL,
        "message": "Preliminary worksheet only. All entered loads are assumed to run together. A licensed electrician must verify cable derating, voltage drop, fault protection, breaker and fuse coordination, starting current, and local code requirements before installation.",
    }


@app.post("/api/export/wiring-pdf")
def export_wiring_pdf(request: HouseWiringRequest):
    estimate = estimate_circuit(request)
    buffer = BytesIO()
    document = SimpleDocTemplate(
        buffer, pagesize=A4, rightMargin=16 * mm, leftMargin=16 * mm,
        topMargin=16 * mm, bottomMargin=16 * mm,
        title="Wattwise House Wiring Estimate",
    )
    styles = getSampleStyleSheet()
    story = [
        Paragraph("Wattwise | House Wiring Estimate", styles["Title"]),
        Paragraph(f"Run name: {escape(request.run_name.strip()) or 'House wiring plan'}", styles["Heading2"]),
        Paragraph("Preliminary single-phase planning worksheet", styles["Normal"]),
        Spacer(1, 6 * mm),
        Paragraph(
            f"Total connected load: {estimate['total_connected_load_w']:,.0f} W "
            f"({estimate['total_connected_load_kw']:.2f} kW) | "
            f"Main route: {estimate['main_route_length_m']:g} m",
            styles["Heading3"],
        ),
    ]

    main = estimate["main"]
    main_table = Table([
        ["Main estimate", "Result"],
        ["Design current", f"{main['design_current_a']:.2f} A"],
        ["Main MCB candidate", f"{main['mcb_rating_a']} A" if main["mcb_rating_a"] else "Outside reference range"],
        ["Main wire reference", f"{main['cable_size_mm2']:g} mm^2" if main["cable_size_mm2"] else "Outside reference range"],
        ["Upstream fuse", "Not assessed"],
        ["Estimated voltage drop", f"{main['estimated_voltage_drop_percent']:.2f}%" if main["estimated_voltage_drop_percent"] is not None else "Not available"],
    ], colWidths=[75 * mm, 85 * mm])
    main_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eaf0ff")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#243754")),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#dce3ed")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
    ]))
    story.extend([main_table, Spacer(1, 7 * mm), Paragraph("Branch recommendations", styles["Heading2"])])

    branch_data = [["Room / circuit", "Load", "Current", "MCB", "Wire", "Voltage drop"]]
    for branch in estimate["branches"]:
        branch_data.append([
            Paragraph(
                f"<b>{escape(branch['room'])} / {escape(branch['circuit_name'])}</b><br/>{escape(branch['elements_summary'])}",
                styles["BodyText"],
            ),
            f"{branch['load_w']:g} W",
            f"{branch['design_current_a']:.2f} A",
            f"{branch['mcb_rating_a']} A" if branch["mcb_rating_a"] else "—",
            f"{branch['cable_size_mm2']:g} mm^2" if branch["cable_size_mm2"] else "Not covered",
            f"{branch['estimated_voltage_drop_percent']:.2f}%" if branch["estimated_voltage_drop_percent"] is not None else "—",
        ])
    branch_table = Table(branch_data, repeatRows=1, colWidths=[58 * mm, 20 * mm, 22 * mm, 17 * mm, 21 * mm, 22 * mm])
    branch_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eaf0ff")),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#dce3ed")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.extend([branch_table, Spacer(1, 6 * mm), Paragraph("Reference and notes", styles["Heading2"])])
    story.append(Paragraph(
        f"Cable ampacity reference: <link href='{CABLE_REFERENCE_URL}' color='#3569e8'>APAR copper house-wire chart</link>, "
        f"approximate values for PVC-insulated conductors in conduit near 40 C. User-entered ampacity correction factor: {estimate['ampacity_correction_factor']:.2f}. "
        "All listed appliance groups are assumed to run together for the main estimate; branch voltage drop applies the grouped load at the longest entered route.",
        styles["BodyText"],
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(Paragraph(
        "Planning estimate only. The single correction factor is not a full installation derating calculation. Fault current, breaker breaking capacity, trip curves, selectivity, upstream fuse coordination, starting current, earthing, and local code checks are not calculated. "
        "A licensed electrician must verify all selections before installation. This document is not an installation specification.",
        styles["BodyText"],
    ))
    document.build(story)
    buffer.seek(0)
    return StreamingResponse(
        buffer,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="wattwise-house-wiring-estimate.pdf"'},
    )
