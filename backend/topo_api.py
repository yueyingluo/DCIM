"""Project-scoped reviews. Keep decisions separate from computed graph."""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from typing import Literal
from functools import lru_cache
import json
from . import glm
from .store import DATA, lock, load, encode
from .topology import analyze, analyze_core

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
    edits = changes(key)
    return {
        **compute(key, m["revision"]),
        "decisions": edits["actions"],
        "changes": edits,
    }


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
        change = changes(key)
        data = change["actions"]
        if d.action == "reset":
            data.pop(d.edge, None)
        else:
            data[d.edge] = d.action
        change["version"] += 1
        change["connections"] = [
            c for c in change["connections"] if c["replaces"] != d.edge
        ]
        path = DATA / key / "corrections.part"
        path.write_bytes(encode(change))
        path.replace(path.with_suffix(".json"))
        return data


class Correction(BaseModel):
    batchId: str | None = Field(default=None, max_length=64)
    name: str = Field(max_length=160)
    kind: str = Field(min_length=1, max_length=60)
    state: Literal["合闸", "分闸", "未知", ""]


class Connection(BaseModel):
    source: str
    target: str
    direction: Literal["forward", "both"]
    replaces: str = ""


class LocalRule(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    source: str = Field(min_length=1, max_length=300)
    signature: str = Field(min_length=1, max_length=1000)
    sheet: str = Field(max_length=100)
    kind: str = Field(max_length=60)
    state: Literal["合闸", "分闸", ""]
    template: str = Field(max_length=160)


class Batch(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    rule: str = Field(min_length=1, max_length=64)
    targets: list[str] = Field(min_length=1, max_length=3000)


class Changes(BaseModel):
    localRules: list[LocalRule] = Field(default_factory=list)
    batches: list[Batch] = Field(default_factory=list)
    revision: int
    version: int
    devices: dict[str, Correction]
    connections: list[Connection]
    actions: dict[str, Literal["accept", "reject"]]


def changes(key):
    path = DATA / key / "corrections.json"
    return (
        json.loads(path.read_bytes())
        if path.exists()
        else dict(version=0, devices={}, connections=[], actions=decisions(key))
    )


@router.put("/{key}")
def update_changes(key: str, d: Changes):
    with lock:
        m = project(key)
        old = changes(key)
        if d.revision != m["revision"] or d.version != old["version"]:
            raise HTTPException(409, "图纸或人工修正已更新，请刷新后重试")
        graph = compute(key, m["revision"])
        nodes = {n["id"] for n in graph["nodes"]}
        links = {e["id"] for e in graph["edges"]}
        if (
            d.devices.keys() - nodes - old["devices"].keys()
            or d.actions.keys() - links - old["actions"].keys()
        ):
            raise HTTPException(422, "对象不存在")
        rules = {rule.id for rule in d.localRules}
        batches = {batch.id: batch for batch in d.batches}
        if len(rules) != len(d.localRules) or len(batches) != len(d.batches):
            raise HTTPException(422, "重复的规则或批次标识")
        for batch in d.batches:
            if batch.rule not in rules or len(set(batch.targets)) != len(batch.targets):
                raise HTTPException(422, "批次对应的规则或对象异常")
        for ident, edit in d.devices.items():
            if not edit.batchId:
                continue
            batch = batches.get(edit.batchId)
            if not batch or ident not in batch.targets:
                raise HTTPException(422, "修正来源与批次不符")
            prev = old["devices"].get(ident)
            if prev and edit.model_dump(exclude_none=True) != prev:
                raise HTTPException(409, "该设备已有修正，无法批量覆盖")
        seen = set()
        for c in d.connections:
            if (
                c.model_dump() not in old["connections"]
                and not {c.source, c.target} <= nodes
            ):
                raise HTTPException(422, "连接端点不存在")
            pair = (c.source, c.target)
            if (
                c.source == c.target
                or pair in seen
                or c.replaces
                and d.actions.get(c.replaces) != "reject"
            ):
                raise HTTPException(422, "无效连接或重复连接")
            seen.add(pair)
        d.version += 1
        target = DATA / key / "corrections.part"
        target.write_bytes(encode(d.model_dump(exclude_none=True)))
        target.replace(target.with_suffix(".json"))
        return d


@lru_cache(maxsize=4)
def scoped(key, revision):
    meta = project(key)
    if meta["revision"] != revision:
        raise HTTPException(409, "图纸已更新，请刷新")
    return analyze_core(meta)


@router.get("/{key}/core")
def core(key: str):
    with lock:
        meta = project(key)
        data = scoped(key, meta["revision"])
        edits = changes(key)
        return {**data, "decisions": edits["actions"], "changes": edits, "glmReady": glm.available()}


@router.post("/{key}/inspect", response_model=glm.Advice)
def inspect_region(key: str, task: glm.Inspection):
    if not glm.available():
        raise HTTPException(403, "GLM 辅助识别未启用")

    def current():
        meta = project(key)
        if task.revision != meta["revision"] or task.version != changes(key)["version"]:
            raise HTTPException(409, "图纸或修正记录已更新，请刷新后再试")
        return meta

    with lock:
        graph = scoped(key, current()["revision"])
    # The provider can take tens of seconds. Do not block local work.
    advice = glm.inspect(task, graph)
    with lock:
        current()
    return advice
