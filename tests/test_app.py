"""Repeatable regression tests for Wattwise's calculation functions."""

import asyncio
import unittest

from fastapi import HTTPException

from app import (
    ApplianceInput,
    ApplianceRequest,
    BillRequest,
    CircuitElement,
    HouseWiringRequest,
    TariffSlab,
    estimate_bill,
    estimate_circuit,
    estimate_load,
    export_wiring_pdf,
    get_config,
    size_branch,
)


def sample_appliances():
    return [ApplianceInput(
        appliance="Fan", variant="Ceiling fan", watts=75,
        quantity=2, hours_per_day=8, counts_in_peak=True,
    )]


def sample_bill(**overrides):
    fields = {
        "appliances": sample_appliances(),
        "state": "Delhi",
        "company": "BRPL - BSES Rajdhani",
        "area": "Urban",
        "phase": "Single phase",
        "rate": 6.5,
        "days_per_month": 30,
    }
    fields.update(overrides)
    return BillRequest(**fields)


class LoadTests(unittest.TestCase):
    def test_load_summary_uses_quantity_and_hours(self):
        result = estimate_load(ApplianceRequest(appliances=sample_appliances()))
        self.assertEqual(result["connected_load_kw"], 0.15)
        self.assertEqual(result["monthly_kwh"], 36.0)

    def test_config_discloses_tariff_snapshot(self):
        config = get_config()
        self.assertEqual(config["tariff_data_snapshot"], "March 2026")
        self.assertIn("cea.nic.in", config["tariff_source_url"])


class BillTests(unittest.TestCase):
    def test_flat_rate_with_fixed_override_and_other_charges(self):
        result = estimate_bill(sample_bill(
            fixed_charge_override_rupees=120,
            other_charges_rupees=27.5,
        ))
        self.assertEqual(result["energy_charge_rupees"], 234)
        self.assertEqual(result["fixed_charge_rupees"], 120)
        self.assertEqual(result["estimated_bill_rupees"], 381.5)
        self.assertEqual(result["fixed_charge_source"], "User-entered bill value")

    def test_cumulative_slabs_charge_units_progressively(self):
        result = estimate_bill(sample_bill(
            rate=None,
            tariff_slabs=[
                TariffSlab(upper_units=20, rate_rupees_per_unit=4),
                TariffSlab(upper_units=None, rate_rupees_per_unit=7),
            ],
        ))
        self.assertEqual(result["monthly_kwh"], 36)
        self.assertEqual(result["energy_charge_rupees"], 192)
        self.assertEqual([row["units_charged"] for row in result["slab_breakdown"]], [20, 16])

    def test_slab_must_have_open_ended_final_row(self):
        with self.assertRaises(HTTPException):
            estimate_bill(sample_bill(rate=None, tariff_slabs=[
                TariffSlab(upper_units=100, rate_rupees_per_unit=5),
            ]))

    def test_slab_limits_must_increase(self):
        with self.assertRaises(HTTPException):
            estimate_bill(sample_bill(rate=None, tariff_slabs=[
                TariffSlab(upper_units=30, rate_rupees_per_unit=5),
                TariffSlab(upper_units=20, rate_rupees_per_unit=7),
                TariffSlab(upper_units=None, rate_rupees_per_unit=9),
            ]))

    def test_bill_requires_rate_or_slabs(self):
        with self.assertRaises(HTTPException):
            estimate_bill(sample_bill(rate=None, tariff_slabs=None))


class CircuitTests(unittest.TestCase):
    def test_derating_factor_can_increase_reference_wire_size(self):
        normal = size_branch(1600, 10, 230, 0.9, 1.0)
        corrected = size_branch(1600, 10, 230, 0.9, 0.4)
        self.assertIsNotNone(normal["cable_size_mm2"])
        self.assertIsNotNone(corrected["cable_size_mm2"])
        self.assertGreater(corrected["cable_size_mm2"], normal["cable_size_mm2"])

    def test_named_groups_are_combined_across_rooms_without_fuse_claim(self):
        request = HouseWiringRequest(elements=[
            CircuitElement(room="Kitchen", circuit_name="Sockets", appliance="Socket", variant="6A", watts=60, quantity=2, route_length_m=8),
            CircuitElement(room="Hall", circuit_name="sockets", appliance="Socket", variant="6A", watts=60, quantity=1, route_length_m=12),
        ])
        result = estimate_circuit(request)
        self.assertEqual(len(result["branches"]), 1)
        branch = result["branches"][0]
        self.assertEqual(branch["load_w"], 180)
        self.assertEqual(branch["route_length_m"], 12)
        self.assertNotIn("fuse_rating_a", result["main"])

    def test_run_name_is_kept_with_circuit_estimate(self):
        request = HouseWiringRequest(
            run_name="Ground floor lights",
            elements=[CircuitElement(
                room="Hall", circuit_name="Lights", appliance="Light", variant="LED",
                watts=12, quantity=4, route_length_m=9,
            )],
        )
        self.assertEqual(estimate_circuit(request)["run_name"], "Ground floor lights")

    def test_longer_route_increases_voltage_drop_estimate(self):
        short = size_branch(500, 5, 230, 0.9)
        long = size_branch(500, 20, 230, 0.9)
        self.assertGreater(long["estimated_voltage_drop_percent"], short["estimated_voltage_drop_percent"])

    def test_pdf_export_returns_a_pdf(self):
        request = HouseWiringRequest(elements=[
            CircuitElement(room="Hall", circuit_name="Lights", appliance="Light", variant="LED", watts=12, quantity=4, route_length_m=9),
        ])
        response = export_wiring_pdf(request)

        async def read_body():
            return b"".join([part async for part in response.body_iterator])

        body = asyncio.run(read_body())
        self.assertEqual(response.media_type, "application/pdf")
        self.assertTrue(body.startswith(b"%PDF"))


if __name__ == "__main__":
    unittest.main()
