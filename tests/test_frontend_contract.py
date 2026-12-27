"""Static smoke checks for the HTML controls used by the browser app."""

import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
HTML = (ROOT / "public" / "index.html").read_text(encoding="utf-8")
JS = (ROOT / "public" / "app.js").read_text(encoding="utf-8")
CSS = (ROOT / "public" / "styles.css").read_text(encoding="utf-8")


class FrontendContractTests(unittest.TestCase):
    def test_tariff_controls_and_results_exist(self):
        for element_id in (
            "rate-mode", "flat-rate-fields", "slab-rate-fields", "tariff-slab-rows",
            "fixed-charge-override", "other-charges", "other-charges-result", "slab-breakdown",
        ):
            with self.subTest(element_id=element_id):
                self.assertIn(f'id="{element_id}"', HTML)
        self.assertIn("function syncTariffMode()", JS)
        self.assertIn("payload.tariff_slabs = slabs", JS)

    def test_circuit_assumptions_are_visible_and_sent(self):
        self.assertIn('id="circuit-derating"', HTML)
        self.assertIn('id="circuit-fuse">Not assessed', HTML)
        self.assertIn("ampacity_correction_factor: Number($('#circuit-derating').value)", JS)
        self.assertIn("single correction factor is not a full installation derating calculation", (ROOT / "app.py").read_text(encoding="utf-8"))

    def test_diagram_wire_and_mobile_layout_hooks_exist(self):
        self.assertIn('id="diagram-wire"', HTML)
        self.assertIn('id="diagram-run-circuit"', HTML)
        self.assertIn('id="diagram-run-name"', HTML)
        self.assertIn("diagram-wire-draft", JS)
        self.assertIn("function runCircuitWorksheetFromDiagram()", JS)
        self.assertIn("function circuitPayloadMatches(previous, current)", JS)
        self.assertIn("Run the circuit worksheet before downloading", JS)
        self.assertIn("addEventListener('pointerdown'", JS)
        self.assertIn("@media(max-width:760px)", CSS)
        self.assertIn(".circuit-panel .circuit-row{min-width:0", CSS)

    def test_room_name_is_user_entered(self):
        self.assertIn("makeInput('text', '', { maxlength: '40', required: true, placeholder: 'e.g. Bedroom, Living room, Office' })", JS)


if __name__ == "__main__":
    unittest.main()
