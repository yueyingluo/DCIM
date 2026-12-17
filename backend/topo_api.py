"""Project-scoped reviews. Keep decisions separate from computed graph."""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from typing import Literal
from functools import lru_cache
import json
from .store import DATA, lock, load, encode
from .topology import analyze

router = APIRouter(prefix="/api/topology")


def project(key):
    if (
        len(key) != 20
        or any(c not in "0123456789abcdef" for c in key)
        or not (DATA / key / "meta.json").exists()
    ):
        raise HTTPException(404, "项目不存在")
    return load(key)


@lru_cache(maxsize=4)
def compute(key, revision):
    return analyze(project(key))


def decisions(key):
    p = DATA / key / "decisions.json"
    raw = json.loads(p.read_bytes()) if p.exists() else {}
    return (
        raw.get("decisions", {})
        if raw.get("revision") == project(key)["revision"]
        else {}
    )


@router.get("/{key}")
def get(key: str):
    m = project(key)
    return {**compute(key, m["revision"]), "decisions": decisions(key)}


class Decision(BaseModel):
    edge: str = Field(max_length=300)
    action: Literal["accept", "reject", "reset"]
    revision: int


@router.post("/{key}")
def review(key: str, d: Decision):
    with lock:
        m = project(key)
        if d.revision != m["revision"]:
            raise HTTPException(409, "图纸已更新，请刷新")
        if not any(e["id"] == d.edge for e in compute(key, m["revision"])["edges"]):
            raise HTTPException(404, "关系不存在")
        data = decisions(key)
        if d.action == "reset":
            data.pop(d.edge, None)
        else:
            data[d.edge] = d.action
        path = DATA / key / "decisions.part"
        path.write_bytes(encode(dict(revision=d.revision, decisions=data)))
        path.replace(path.with_suffix(".json"))
        return data
