"""FastAPI backend for the Vercel-hosted electricity estimator."""

import math
from typing import Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from appliance_data import APPLIANCE_CATALOG
from tariff_data import DISTRIBUTION_COMPANIES, TARIFF_SOURCE, estimate_fixed_charge
from wiring_data import CABLE_REFERENCE, CABLE_REFERENCE_URL, FUSE_RATINGS_A, MCB_RATINGS_A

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


class BillRequest(ApplianceRequest):
    state: str
    company: str
    area: Literal["Urban", "Rural"]
    phase: Literal["Single phase", "Three phase"]
    rate: float = Field(ge=0, le=100000)
    days_per_month: int = Field(default=30, ge=1, le=31)


class CircuitElement(BaseModel):
    appliance: str
    variant: str
    watts: float = Field(gt=0, le=100000)
    quantity: int = Field(ge=1, le=1000)
    route_length_m: float = Field(default=10, ge=1, le=500)


class HouseWiringRequest(BaseModel):
    elements: list[CircuitElement] = Field(min_length=1, max_length=40)
    voltage_v: float = Field(default=230, ge=200, le=250)
    power_factor: float = Field(default=0.9, ge=0.5, le=1)
    main_route_length_m: float = Field(default=15, ge=1, le=500)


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

    summary = summarize_load(request.appliances, request.days_per_month)
    fixed_charge, fixed_rule = estimate_fixed_charge(
        state=request.state,
        company=request.company,
        load_kw=summary["suggested_connection_kw"],
        monthly_kwh=summary["monthly_kwh"],
        area=request.area,
        phase=request.phase,
    )
    energy_charge = summary["monthly_kwh"] * request.rate
    return {
        **summary,
        "energy_rate_rupees_per_kwh": request.rate,
        "energy_charge_rupees": round(energy_charge, 2),
        "fixed_charge_rupees": round(fixed_charge, 2),
        "fixed_charge_rule": fixed_rule,
        "estimated_bill_rupees": round(energy_charge + fixed_charge, 2),
    }


def size_branch(load_w: float, route_length_m: float, voltage_v: float, power_factor: float) -> dict:
    current = load_w / (voltage_v * power_factor)
    mcb = next((rating for rating in MCB_RATINGS_A if rating >= current), None)
    cable = next((row for row in CABLE_REFERENCE if mcb is not None and row["conduit"] >= mcb and row["size_mm2"] >= 1.5), None)
    fuse = next((rating for rating in FUSE_RATINGS_A if rating >= current), None)
    if cable is None:
        return {
            "load_w": round(load_w, 1),
            "design_current_a": round(current, 2),
            "mcb_rating_a": mcb,
            "fuse_rating_a": fuse,
            "cable_size_mm2": None,
            "cable_reference_ampacity_a": None,
            "estimated_voltage_drop_percent": None,
            "estimated_voltage_drop_percent": None,
        }

    resistance_ohm_km = 17.241 / cable["size_mm2"]
    voltage_drop_v = 2 * route_length_m * current * resistance_ohm_km / 1000
    return {
        "load_w": round(load_w, 1),
        "design_current_a": round(current, 2),
        "mcb_rating_a": mcb,
        "fuse_rating_a": fuse,
        "cable_size_mm2": cable["size_mm2"],
        "cable_reference_ampacity_a": cable["conduit"],
        "estimated_voltage_drop_percent": round(voltage_drop_v / voltage_v * 100, 2),
    }


@app.post("/api/estimate/circuit")
def estimate_circuit(request: HouseWiringRequest):
    """Return per-element branch and whole-house preliminary single-phase sizing."""
    branches = []
    total_load_w = 0.0
    for element in request.elements:
        load_w = element.watts * element.quantity
        total_load_w += load_w
        result = size_branch(load_w, element.route_length_m, request.voltage_v, request.power_factor)
        result.update({
            "appliance": element.appliance,
            "variant": element.variant,
            "watts_each": element.watts,
            "quantity": element.quantity,
            "route_length_m": element.route_length_m,
        })
        result.pop("fuse_rating_a", None)
        branches.append(result)

    main = size_branch(total_load_w, request.main_route_length_m, request.voltage_v, request.power_factor)
    return {
        "branches": branches,
        "total_connected_load_w": round(total_load_w, 1),
        "total_connected_load_kw": round(total_load_w / 1000, 3),
        "main_route_length_m": request.main_route_length_m,
        "main": main,
        "reference": "Approximate copper house-wire ampacity figures published by APAR for PVC-insulated wire in conduit near 40°C.",
        "reference_url": CABLE_REFERENCE_URL,
        "message": "Preliminary worksheet only. All entered loads are assumed to run together. A licensed electrician must verify cable derating, voltage drop, fault protection, breaker and fuse coordination, starting current, and local code requirements before installation.",
    }
