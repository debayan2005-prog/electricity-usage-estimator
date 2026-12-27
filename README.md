# Wattwise

**A home electricity planning tool for India.** Wattwise helps households estimate the electrical load of their appliances, choose a practical connection size, and get an indicative monthly electricity bill.

[Open Wattwise](https://electricity-usage-estimator.vercel.app)

## What you can do

- **Plan a new connection:** Build an appliance list and view connected load, estimated peak load, and suggested connection capacity in kW and kVA.
- **Estimate a monthly bill:** Enter appliance usage, select your State or Union Territory and distribution company, then provide the energy rate shown on your bill.
- **Review a circuit:** Use the preliminary single-phase worksheet to estimate design current, a nominal MCB candidate, a product-referenced copper conductor size, and voltage drop.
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
4. Enter the rate from your electricity bill as rupees per unit or rupees per kWh, and set the billing period.
5. Select **Estimate my bill** to see monthly energy use, energy charges, estimated fixed charges, and the estimated total.

One electricity unit is equal to one kilowatt-hour (kWh), so the two rate labels use the same calculation.

### Review a single-phase circuit

1. Open **Circuit worksheet** from the dashboard.
2. Enter the circuit load, supply voltage, power factor, one-way route length, and installation method.
3. Review the estimated current and preliminary MCB and cable candidates.

The cable ampacity figures refer to the listed Polycab Optima+ LF FR copper wire data and its stated installation conditions. The voltage-drop figure uses the listed conductor resistance at 20°C. This worksheet does not check every sizing condition, including temperature and grouping derating, fault levels, protective-device trip characteristics, motor starting current, earthing, or local requirements. It is a planning aid for licensed electricians, not an installation specification. A visual wiring-design workspace for residential and industrial projects is a future extension.

## How the estimates work

- **Connected load** is the sum of appliance wattage multiplied by quantity.
- **Peak load** sums the appliances marked for peak use.
- **Suggested connection size** applies a 20% planning margin to peak load, then rounds up to the next 0.5 kW step.
- **Suggested kVA** converts the suggested kW using an assumed power factor of 0.9.
- **Monthly energy** is calculated from appliance wattage, quantity, daily hours of use, and billing days.
- **Estimated bill** combines the entered energy rate with an estimated fixed charge for the selected utility and connection details.

## How the project is built

Wattwise uses a lightweight web interface and a Python calculation service:

- **Frontend:** HTML, CSS, and JavaScript in `public/` provide the responsive dashboard, appliance forms, and result views.
- **Backend:** Python and FastAPI in `app.py` validate calculator inputs and calculate load, energy, and bill estimates.
- **Appliance data:** `appliance_data.py` contains the appliance and model choices with typical starting wattages.
- **Tariff data:** `tariff_data.py` contains State and distribution-company options and the fixed-charge estimate rules based on the CEA tariff compilation.
- **Wiring reference data:** `wiring_data.py` contains the published single-phase copper-wire ratings used by the preliminary circuit worksheet.
- **Hosting:** The project is deployed on Vercel.

## Estimate limitations

Wattwise is for planning and educational use. Appliance wattages and usage hours affect the results, and actual demand can vary. The bill estimate is not an official utility calculation: tariff slabs, duties, taxes, subsidies, rebates, fuel adjustments, and other local charges may change the amount due. Always check your latest electricity tariff or contact your distribution company before making a connection or billing decision.

## Author

**Debayan Laha** · [Portfolio](https://portfolio-9lt9.vercel.app/) · [GitHub](https://github.com/debayan2005-prog) · [LinkedIn](https://www.linkedin.com/in/debayan-laha-0b05b2329/) · [X](https://x.com/LahaDebayan)
