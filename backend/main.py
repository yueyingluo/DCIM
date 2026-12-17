"""Single origin REST API and compiled React frontend."""

import json, tempfile
from pathlib import Path
from typing import Literal
from fastapi import FastAPI, HTTPException, UploadFile
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel, FiniteFloat, Field
from .store import ROOT, DATA, load, import_file, lock, encode

app = FastAPI(title="图屿 · 图纸整理")


class Sheet(BaseModel):
    id: str
    seq: int
    number: str
    title: str = Field(min_length=1, max_length=512)
    category: str
    bounds: tuple[FiniteFloat, FiniteFloat, FiniteFloat, FiniteFloat]
    original: tuple[FiniteFloat, FiniteFloat, FiniteFloat, FiniteFloat]
    method: str
    issues: list[str]
    approved: bool = False
    excluded: bool = False
    textCount: int = 0
    outside: list[str] = Field(default_factory=list)


class Review(BaseModel):
    revision: int
    sheets: list[Sheet] = Field(min_length=1, max_length=3000)


def project(key):
    if (
        len(key) != 20
        or not all(c in "0123456789abcdef" for c in key)
        or not (DATA / key / "meta.json").exists()
    ):
        raise HTTPException(404, "项目不存在")
    return load(key)


@app.get("/api/projects")
def projects():
    return sorted(
        [load(p.parent.name) for p in DATA.glob("*/meta.json")], key=lambda p: p["name"]
    )


@app.post("/api/projects")
def ingest(file: UploadFile):
    name = Path(file.filename or "").name
    ext = Path(name).suffix.lower()
    if ext not in [".dwg", ".dxf"]:
        raise HTTPException(422, "仅支持 DWG 与 DXF")
    with tempfile.TemporaryDirectory() as tmp:
        p = Path(tmp) / ("upload" + ext)
        with p.open("wb") as dest:
            while chunk := file.file.read(2**20):
                if dest.tell() + len(chunk) > 128 * 2**20:
                    raise HTTPException(413, "单个文件上限为 128 MB")
                dest.write(chunk)
        try:
            return import_file(p, name)
        except Exception as exc:
            raise HTTPException(
                422, "读取失败，请检查图纸版本和依赖，或另存为 DXF 后重试"
            ) from exc


@app.get("/api/projects/{key}/{layer}")
def geometry(key: str, layer: Literal["items", "handles"]):
    project(key)
    return FileResponse(
        DATA / key / (layer + ".json.gz"),
        headers={"Content-Encoding": "gzip", "Cache-Control": "private, max-age=86400"},
        media_type="application/json",
    )


@app.put("/api/projects/{key}")
def update(key: str, review: Review):
    with lock:
        m = project(key)
        if review.revision != m["revision"]:
            raise HTTPException(409, "版本已变化，请刷新后再试")
        if len({s.id for s in review.sheets}) != len(review.sheets):
            raise HTTPException(422, "子图标识重复")
        for s in review.sheets:
            l, t, r, b = s.bounds
            if l >= r or t >= b:
                raise HTTPException(422, "边界无效")
        review.revision += 1
        p = DATA / key / "review.part"
        p.write_bytes(encode(review.model_dump()))
        p.replace(p.with_suffix(".json"))
        return project(key)


from .topo_api import router as topology_router
app.include_router(topology_router)

app.mount("/", StaticFiles(directory=ROOT / "frontend/dist", html=True), name="app")
