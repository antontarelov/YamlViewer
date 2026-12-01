# YAML Viewer

A responsive, temporary-session YAML/YML and ZIP viewer. Upload one or more YAML files or a ZIP archive and explore parsed content in a visual view or raw YAML mode.

## Features
- YAML/YML and ZIP uploads
- Multi-file navigation and search
- Visual structured-data view and raw YAML view
- Image previews and individual image downloads for images bundled in ZIP archives
- Responsive layout for desktop, iPad and mobile
- Safe YAML parsing with PyYAML's safe loader
- Uploads are held in memory for the session and expire after one hour; no archive is written to persistent disk

## Run locally
1. Create a virtual environment: `python -m venv .venv`
2. Activate it: `source .venv/bin/activate`
3. Install dependencies: `pip install -r requirements.txt`
4. Start the server: `uvicorn app:app --reload`
5. Open http://127.0.0.1:8000

## Deploy
Configured for Render with `render.yaml`. The app uses the free web service plan and Frankfurt region.

## Limits
- 75 MB per uploaded file
- 500 YAML/archive entries
- 160 MB total uncompressed ZIP content
- 4 MB per YAML file
- Sessions expire after one hour; temporary in-memory data is also cleared on process restart

## Security notes
YAML is parsed with `yaml.safe_load_all`; arbitrary Python object constructors are not enabled. ZIP paths are normalized and upload sizes are bounded. This first version intentionally does not fetch remote URLs embedded in YAML.
