# Wattwise

**A home electricity planning tool for India.** Wattwise helps households estimate the electrical load of their appliances, choose a practical connection size, and get an indicative monthly electricity bill.

[Open Wattwise](https://electricity-usage-estimator.vercel.app)

## What you can do

- **Plan a new connection:** Build an appliance list and view connected load, estimated peak load, and suggested connection capacity in kW and kVA.
- **Estimate a monthly bill:** Enter appliance usage, select your State or Union Territory and distribution company, then provide a flat rate or cumulative unit slabs from your bill. Add the exact fixed charge from the bill and other charges when known.
- **Plan house wiring:** Assign each appliance group to a room and named circuit. Groups with the same circuit name are combined for preliminary branch recommendations, with main supply estimates for the whole house.
- **Draw a household diagram:** Place common electrical symbols on a canvas, route wires by hand, edit labels, and move or remove symbols. Save the design in the current browser, download it as SVG, or print a combined report with the latest sizing results.
- **Start with common appliances:** Pick an appliance and model type from the menus. Wattwise fills in a typical wattage that you can adjust to match the product label.
- **Plan in one place:** Use the dashboard to open either calculator and review the results.

## How to use Wattwise

### Calculate your required connection load

1. Open **Load calculator** from the dashboard.
2. Add each appliance you expect to use. Choose its type, set its wattage and quantity, and mark whether it may run at peak time.
3. Review connected load and estimated peak load. Wattwise adds a planning margin and suggests a connection size in kW and kVA.

### Estimate monthly energy use and cost

1. Open **Bill estimator**.
2. Select your State or Union Territory, distribution company, home area, and connection phase.
3. Add appliances and enter how many hours per day each one is used.
4. Choose a flat rate or cumulative unit slabs, enter the values from your electricity bill or applicable tariff schedule, and set the billing period. Add the fixed charge from your bill when you know it; otherwise Wattwise uses an indicative estimate.
5. Select **Estimate my bill** to see monthly energy use, slab-by-slab energy charges, fixed charges, other entered charges, and the estimated total.

One electricity unit is equal to one kilowatt-hour (kWh), so the two rate labels use the same calculation. The CEA March 2026 compilation is a reference snapshot, not a live tariff feed. Wattwise does not automatically choose a tariff schedule by distributor or consumer category and does not calculate all duties, taxes, rebates, subsidies, fuel adjustments, or other utility charges.

### Plan a household wiring load list

1. Open **Circuit worksheet** from the dashboard.
2. Add each light, fan, or other appliance group. Choose its room and circuit name, select its type, check the wattage, set the quantity, and enter the one-way route length. Use the same circuit name for items on one branch circuit.
3. Enter supply voltage, power factor, the main supply route length, and a cable ampacity correction factor supplied by the cable maker or electrician for the installation.
4. Review one recommendation per named circuit and the whole-house main supply summary. Select **Download PDF** to save the sizing worksheet.

The cable ampacity figures refer to APAR's approximate copper house-wire chart for PVC-insulated conductors in conduit near 40°C. The user-entered correction factor scales this reference ampacity, but it does not replace a full installation-specific derating assessment. All entered appliance groups are assumed to run together when estimating the main supply. Branch voltage drop treats the grouped load as if it were at the longest entered route; real device locations and route segments can produce different results. MCB and wire results are preliminary reference candidates. Fault current, breaking capacity, trip curves, selectivity, upstream fuse coordination, starting current, earthing, and local code requirements are not calculated. A licensed electrician must verify the design; this worksheet is not an installation specification.

### Draw a household wiring diagram

1. Open **Wiring diagram** from the dashboard.
2. Choose a symbol. Its label is filled in automatically (for example, **Fan 1**, then **Fan 2**) and remains editable. Select **Place symbol**, then click the canvas as many times as needed to place that symbol repeatedly. Press **Esc** or choose another tool to stop placing.
3. Select **Connect wire**, click the starting symbol, click the canvas wherever you want each bend, then click the destination symbol. Use **Select / move** to reposition symbols.
4. Use **Undo** and **Redo** to step through drawing changes. Enter a **Run name** and choose **Run circuit worksheet** before downloading the report. The report uses the current worksheet inputs and includes the run name; if you change a circuit input, run the worksheet again. **Save design** keeps the drawing in this browser. Download the SVG for a portable diagram, or choose **Download design report**, then open it and choose **Print / Save as PDF**.

The palette includes lights, ceiling and exhaust fans, switches and regulators, 6 A and 16 A sockets, AC and geyser points, bell components, main switch, MCB, RCCB/ELCB, fuse, meter, distribution board, inverter/UPS, changeover switch, junction box, earth terminal, and neutral link. Labels are numbered automatically by symbol type and can be edited. The canvas is a conceptual schematic editor. It is not a scaled floor plan or a construction drawing, and it does not validate the electrical design.

## How the estimates work

- **Connected load** is the sum of appliance wattage multiplied by quantity.
- **Peak load** sums the appliances marked for peak use.
- **Suggested connection size** applies a 20% planning margin to peak load, then rounds up to the next 0.5 kW step.
- **Suggested kVA** converts the suggested kW using an assumed power factor of 0.9.
- **Monthly energy** is calculated from appliance wattage, quantity, daily hours of use, and billing days.
- **Estimated bill** applies the entered flat rate or cumulative slabs, then adds an indicative utility fixed charge (or the user-entered fixed charge) and other charges the user enters.

## Run the regression tests

From the project folder, install the project dependencies and run:

```powershell
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
```

The tests cover load math, flat and slab billing, invalid slab schedules, correction-factor wire selection, grouped circuits, route-length voltage-drop behavior, PDF export, and key front-end control contracts. They do not replace full browser checks; before releases, exercise multi-bend wiring and narrow-screen layouts in a real browser.

## How the project is built

Wattwise uses a lightweight web interface and a Python calculation service:

- **Frontend:** HTML, CSS, and JavaScript in `public/` provide the responsive dashboard, appliance forms, and result views.
- **Backend:** Python and FastAPI in `app.py` validate calculator inputs and calculate load, energy, and bill estimates.
- **Appliance data:** `appliance_data.py` contains the appliance and model choices with typical starting wattages.
- **Tariff data:** `tariff_data.py` contains State and distribution-company options and the fixed-charge estimate rules based on the CEA tariff compilation.
- **Wiring reference data:** `wiring_data.py` contains APAR's approximate copper house-wire ratings and common nominal protection classes used by the preliminary circuit worksheet.
- **Hosting:** The project is deployed on Vercel.

## Estimate limitations

Wattwise is for planning and educational use. Appliance wattages and usage hours affect the results, and actual demand can vary. The bill estimate is not an official utility calculation: tariff slabs, duties, taxes, subsidies, rebates, fuel adjustments, and other local charges may change the amount due. Always check your latest electricity tariff or contact your distribution company before making a connection or billing decision.

## Author

**Debayan Laha** · [Portfolio](https://portfolio-9lt9.vercel.app/) · [GitHub](https://github.com/debayan2005-prog) · [LinkedIn](https://www.linkedin.com/in/debayan-laha-0b05b2329/) · [X](https://x.com/LahaDebayan)
© 2026 Debayan Laha. All rights reserved.
