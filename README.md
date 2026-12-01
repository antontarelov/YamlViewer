# Archive

A private-by-default, temporary-session archive viewer. Upload a ZIP containing YAML/JSON data and media files, then explore recognised social posts in a visual timeline.

## Current features
- Upload ZIP archives or individual YAML, YML and JSON files
- Extract image assets from ZIP archives and preview/save them alongside posts
- Automatically detect publication-like records across nested data structures
- Chronological feed with search across post text, author names, file names and inline comments
- Filter by year, month, posts with photos, and posts with comments
- Newest-first / oldest-first sorting and incremental loading
- File browser, structured data view and raw source view
- Responsive interface for desktop, tablet and mobile
- Safe YAML parsing with PyYAML's safe loader
- Uploads stay in memory for a temporary session and expire after one hour; process restarts also clear sessions

## Supported input
The first archive adapter targets VK-style exports whose post records contain recognisable text/date/attachment/engagement fields. YAML and JSON files are parsed as data; images bundled in the ZIP are matched to attachment paths where possible. Different platform exports may need a dedicated adapter before their posts and media can be displayed correctly.

## Run locally
1. Create a virtual environment: `python -m venv .venv`
2. Activate it: `source .venv/bin/activate`
3. Install dependencies: `pip install -r requirements.txt`
4. Start the server: `uvicorn app:app --reload`
5. Open http://127.0.0.1:8000

## Deploy
Configured for Render with `render.yaml`. The app uses the connected GitHub repository and automatic deployment.

## Limits
- 75 MB per uploaded file
- 500 archive entries
- 160 MB total uncompressed ZIP content
- 4 MB per YAML/JSON data file
- 20 MB per extracted image
- Sessions expire after one hour; temporary in-memory data is also cleared on process restart

## Security notes
YAML is parsed with `yaml.safe_load_all`; arbitrary Python object constructors are not enabled. ZIP paths are normalized and upload sizes are bounded. The app does not fetch remote URLs embedded in archive data.
