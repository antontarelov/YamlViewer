from __future__ import annotations

import io
import time
import uuid
import zipfile
from datetime import date, datetime
from pathlib import PurePosixPath
from typing import Any
from urllib.parse import quote

import yaml
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import HTMLResponse, Response
from fastapi.staticfiles import StaticFiles

app = FastAPI(title="Archive", docs_url=None, redoc_url=None)
app.mount("/static", StaticFiles(directory="static"), name="static")

MAX_UPLOAD = 75 * 1024 * 1024
MAX_UNPACKED = 160 * 1024 * 1024
MAX_YAML = 4 * 1024 * 1024
MAX_FILES = 500
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".avif", ".bmp"}
SESSIONS: dict[str, dict[str, Any]] = {}


def clean_expired() -> None:
    now = time.time()
    for key in list(SESSIONS):
        if now - SESSIONS[key]["created"] > 60 * 60:
            del SESSIONS[key]


def json_safe(value: Any, depth: int = 0) -> Any:
    if depth > 40:
        return "[Maximum nesting depth reached]"
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, dict):
        return {str(k): json_safe(v, depth + 1) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [json_safe(v, depth + 1) for v in value]
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    return str(value)


def safe_name(name: str) -> str:
    name = name.replace("\\", "/")
    parts = [p for p in PurePosixPath(name).parts if p not in ("", ".", "..")]
    return "/".join(parts) or "unnamed"


def parse_yaml(name: str, raw: bytes) -> dict[str, Any]:
    if len(raw) > MAX_YAML:
        return {"name": name, "error": "YAML file exceeds the 4 MB limit.", "documents": [], "raw": ""}
    try:
        text = raw.decode("utf-8-sig")
        docs = [json_safe(x) for x in yaml.safe_load_all(text)]
        docs = [x for x in docs if x is not None]
        return {"name": name, "documents": docs, "raw": text}
    except UnicodeDecodeError:
        return {"name": name, "error": "This file is not valid UTF-8 text.", "documents": [], "raw": ""}
    except yaml.YAMLError as exc:
        return {"name": name, "error": f"Could not parse YAML: {str(exc)[:300]}", "documents": [], "raw": ""}


@app.get("/", response_class=HTMLResponse)
async def home():
    with open("static/index.html", encoding="utf-8") as f:
        return f.read()


@app.get("/api/health")
async def health():
    return {"ok": True, "app": "archive"}


@app.post("/api/upload")
async def upload(files: list[UploadFile] = File(...)):
    clean_expired()
    if not files:
        raise HTTPException(400, "Choose a YAML, JSON file or ZIP archive.")

    yaml_items: list[tuple[str, bytes]] = []
    assets: dict[str, tuple[bytes, str]] = {}
    total_unpacked = 0
    for upload in files:
        data = await upload.read(MAX_UPLOAD + 1)
        if len(data) > MAX_UPLOAD:
            raise HTTPException(413, f"{upload.filename or 'File'} exceeds the 75 MB upload limit.")
        filename = safe_name(upload.filename or "upload")
        if filename.lower().endswith(".zip"):
            try:
                archive = zipfile.ZipFile(io.BytesIO(data))
            except zipfile.BadZipFile:
                raise HTTPException(400, f"{filename} is not a valid ZIP archive.")
            entries = [x for x in archive.infolist() if not x.is_dir()]
            if len(entries) > MAX_FILES:
                raise HTTPException(413, "ZIP contains too many files (maximum 500).")
            for info in entries:
                member = safe_name(info.filename)
                if info.file_size > MAX_UPLOAD:
                    continue
                total_unpacked += info.file_size
                if total_unpacked > MAX_UNPACKED:
                    raise HTTPException(413, "Unpacked ZIP contents exceed the 160 MB safety limit.")
                ext = PurePosixPath(member).suffix.lower()
                if ext in (".yaml", ".yml", ".json"):
                    if info.file_size <= MAX_YAML:
                        yaml_items.append((member, archive.read(info)))
                elif ext in IMAGE_EXTS and info.file_size <= 20 * 1024 * 1024:
                    content = archive.read(info)
                    mime = {
                        ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
                        ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif",
                        ".bmp": "image/bmp",
                    }.get(ext, "application/octet-stream")
                    assets[member] = (content, mime)
        elif filename.lower().endswith((".yaml", ".yml", ".json")):
            yaml_items.append((filename, data))
        else:
            raise HTTPException(400, f"Unsupported file: {filename}. Upload .yaml, .yml, .json or .zip.")

    if not yaml_items:
        raise HTTPException(400, "No supported .yaml, .yml or .json data files found in the upload.")
    if len(yaml_items) > MAX_FILES:
        raise HTTPException(413, "Too many YAML files (maximum 500).")

    parsed = [parse_yaml(name, raw) for name, raw in yaml_items]
    sid = uuid.uuid4().hex
    SESSIONS[sid] = {"created": time.time(), "assets": assets}
    for item in parsed:
        item["id"] = uuid.uuid4().hex[:10]
        item["documentsCount"] = len(item["documents"])
    return {
        "session": sid,
        "files": parsed,
        "assets": [{"name": name, "url": f"/api/asset/{sid}/{quote(name, safe='/')}"} for name in assets],
        "summary": {
            "files": len(parsed),
            "documents": sum(x["documentsCount"] for x in parsed),
            "images": len(assets),
        },
    }


@app.get("/api/asset/{session_id}/{asset_path:path}")
async def get_asset(session_id: str, asset_path: str):
    clean_expired()
    session = SESSIONS.get(session_id)
    if not session:
        raise HTTPException(404, "Upload session expired. Please upload the archive again.")
    name = safe_name(asset_path)
    item = session["assets"].get(name)
    if not item:
        raise HTTPException(404, "Image not found.")
    data, mime = item
    return Response(data, media_type=mime, headers={"Content-Disposition": f'inline; filename="{PurePosixPath(name).name}"', "Cache-Control": "private, max-age=300"})


@app.get("/api/download/{session_id}/{asset_path:path}")
async def download_asset(session_id: str, asset_path: str):
    clean_expired()
    session = SESSIONS.get(session_id)
    if not session:
        raise HTTPException(404, "Upload session expired.")
    name = safe_name(asset_path)
    item = session["assets"].get(name)
    if not item:
        raise HTTPException(404, "Image not found.")
    data, mime = item
    filename = PurePosixPath(name).name.replace('"', "")
    return Response(data, media_type=mime, headers={"Content-Disposition": f'attachment; filename="{filename}"'})


@app.on_event("shutdown")
async def shutdown():
    SESSIONS.clear()
