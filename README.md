# Wattwise

Wattwise is a household load and electricity bill estimator for India. It uses a Python FastAPI backend and a responsive static web interface. Vercel can serve the files in `public/` from its CDN and run the FastAPI app as a Python function.

## Deploy on Vercel

1. Commit and push this project to a GitHub repository.
2. In Vercel, choose **Add New → Project** and import that GitHub repository.
3. Keep the project root set to the repository root. Let Vercel detect the FastAPI app and Python runtime.
4. Deploy. The dashboard is served from `public/index.html`; estimate requests are handled by the FastAPI endpoints in `app.py`.

The project uses `requirements.txt` for Python dependencies and `.python-version` to select Python 3.13. No environment variables are required.

## API routes

- `GET /api/health` — service status
- `GET /api/config` — appliance and distribution-company options
- `POST /api/estimate/load` — load and connection-size estimate
- `POST /api/estimate/bill` — energy and bill estimate

Appliance wattages are typical starting values. Users can edit them to match the appliance label. Fixed-charge rules are estimates based on the CEA tariff compilation and do not include every local slab, subsidy, tax, or surcharge.
