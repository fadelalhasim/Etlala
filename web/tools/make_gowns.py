"""Builds the site's 3D gowns by simulating real cloth in Blender.

    blender -b --factory-startup --python web/tools/make_gowns.py -- [--keep] [gown ids]

Every piece is a regular grid (columns around the body, rows from top to
bottom), so the site needs only quantized positions and baked shading. Output
goes to web/public/models.
"""
import json
import math
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

OUT = Path(__file__).resolve().parent.parent / "public" / "models"
COLS = 240
# --keep rebuilds sleeves, bodice and shading around skirts that are already simulated.
KEEP = "--keep" in sys.argv
TAU = math.tau

# Dress form ----------------------------------------------------------------
# height, half width, half depth, forward offset (metres)
RINGS = np.array([
    (0.00, 0.130, 0.100, 0.000), (0.45, 0.136, 0.104, 0.000), (0.62, 0.152, 0.112, -0.002),
    (0.80, 0.168, 0.122, -0.006), (0.89, 0.171, 0.124, -0.008), (0.98, 0.148, 0.106, -0.004),
    (1.08, 0.116, 0.086, 0.000), (1.16, 0.126, 0.092, 0.004), (1.24, 0.143, 0.100, 0.008),
    (1.31, 0.152, 0.096, 0.004), (1.37, 0.160, 0.084, -0.004), (1.405, 0.152, 0.070, -0.010),
    (1.43, 0.118, 0.058, -0.014), (1.45, 0.076, 0.052, -0.014), (1.48, 0.056, 0.053, -0.008),
    (1.56, 0.052, 0.052, 0.002),
])
_Y = np.linspace(0, 1.56, 600)
_K = np.exp(-0.5 * (np.arange(-24, 25) / 8.0) ** 2)
_K /= _K.sum()


def _smooth(column):
    raw = np.interp(_Y, RINGS[:, 0], RINGS[:, column])
    return np.convolve(np.pad(raw, 24, mode="edge"), _K, mode="valid")


_W, _D, _O = _smooth(1), _smooth(2), _smooth(3)


def body(theta, y, offset=0.0):
    """Point on the form. theta 0 faces forward, +z is forward, y is up."""
    w = np.interp(y, _Y, _W) + offset
    d = np.interp(y, _Y, _D) + offset
    x = w * np.sin(theta)
    z = d * np.cos(theta) + np.interp(y, _Y, _O)
    front = np.clip(np.cos(theta), 0, None)
    for side in (-1, 1):
        z = z + 0.036 * front * np.exp(-(((x - side * 0.072) / 0.046) ** 2 + ((y - 1.262) / 0.050) ** 2))
    return np.stack([x, np.broadcast_to(y, x.shape), z], axis=-1)


def angles(cols=COLS):
    return np.arange(cols) / cols * TAU


def wrap(theta):
    """Angle from the front, from -pi to pi."""
    return (theta + math.pi) % TAU - math.pi


# Gowns -----------------------------------------------------------------------
# fabric: half angle of the cut cone (90 is a full circle skirt)
# hoop: petticoat radius at the floor; pleats add orderly fullness
GOWNS = {
    "lujain": dict(neck="sweetheart", skirt="full", fabric=76, hoop=0.60, pleats=22, depth=0.16, hem=1.13, train=0.95, stiff=6.0),
    "yasmin": dict(neck="boat", sleeves="long", skirt="full", fabric=66, hoop=0.43, pleats=0, depth=0, hem=1.12, train=0.70, stiff=0.6),
    "nada": dict(neck="vneck", skirt="mermaid", knee=0.50, fabric=64, hoop=0.34, pleats=0, depth=0, hem=1.09, train=0.85, stiff=1.2),
    "joori": dict(neck="sweetheart", sleeves="band", skirt="full", fabric=74, hoop=0.46, pleats=16, depth=0.10, hem=1.11, train=0.0, stiff=0.8),
    "ghaim": dict(neck="square", skirt="full", fabric=80, hoop=0.50, pleats=26, depth=0.14, hem=0.74, train=0.0, stiff=4.0),
    "canaan": dict(neck="boat", sleeves="bell", skirt="full", fabric=34, hoop=0.27, pleats=0, depth=0, hem=1.05, train=0.0, stiff=2.0),
    "henna": dict(neck="vneck", sleeves="long", skirt="full", fabric=48, hoop=0.34, pleats=0, depth=0, hem=1.05, train=0.25, stiff=1.0),
    "layl": dict(neck="cowl", skirt="full", fabric=27, hoop=0.18, pleats=0, depth=0, hem=1.08, train=0.35, stiff=0.3),
    "toot": dict(neck="sweetheart", sleeves="band", skirt="mermaid", knee=0.56, fabric=54, hoop=0.30, pleats=0, depth=0, hem=1.06, train=0.40, stiff=2.5),
}

WAIST = 1.075


def neckline(kind, theta):
    a = np.abs(wrap(theta))
    front = np.clip(np.cos(theta), 0, None)
    if kind == "sweetheart":
        scoop = 0.030 * np.exp(-((a / 0.62) ** 2) * 1.0) * (1 - 0.0) - 0.0
        dip = 0.040 * np.exp(-((a / 0.16) ** 2))
        return 1.292 + 0.030 * front + scoop * 0.4 - dip - 0.035 * np.clip(-np.cos(theta), 0, None)
    if kind == "square":
        rise = 1 / (1 + np.exp(-(a - 0.80) * 22)) * (1 / (1 + np.exp((a - 2.25) * 12)))
        return 1.325 + 0.098 * rise
    if kind == "vneck":
        v = np.clip(1 - a / 0.95, 0, 1)
        back = np.clip((a - 2.2) / 0.94, 0, 1)
        return 1.436 - 0.165 * v ** 0.9 - 0.10 * back
    if kind == "cowl":
        v = np.clip(1 - a / 1.15, 0, 1)
        back = np.clip((a - 1.7) / 1.44, 0, 1)
        return 1.420 - 0.095 * v ** 0.7 - 0.23 * back ** 0.8
    return 1.448 - 0.012 * front  # boat


def bodice(g, rows=56):
    theta = angles()
    top = neckline(g["neck"], theta)
    t = np.linspace(0, 1, rows)[:, None]
    y = top[None, :] + (WAIST - 0.012 - top[None, :]) * t
    grid = body(np.broadcast_to(theta, y.shape), y, 0.0065)
    if g["neck"] == "cowl":
        # Soft swags of loose fabric across the chest.
        a = np.abs(wrap(theta))[None, :]
        fall = np.exp(-((a / 0.75) ** 2)) * np.exp(-((t / 0.42) ** 2))
        drape = fall * (0.5 + 0.5 * np.cos(t * 30 - a ** 2 * 5))
        grid[..., 2] += 0.030 * drape
        grid[..., 1] -= 0.020 * fall * (1 - (a / 1.1) ** 2).clip(0)
    return grid


def skirt_start(g, rows=84):
    """Flat cut of the skirt, held out as a cone before gravity takes it."""
    theta = angles()
    back = np.exp(-((wrap(theta + math.pi) / 0.85) ** 2))
    phi = math.radians(g["fabric"])
    s = np.linspace(0, 1, rows)
    if g["skirt"] == "mermaid":
        fixed = int(rows * 0.50)
        knee = g["knee"]
        upper_y = np.linspace(WAIST, knee, fixed)
        # The fitted part flows over the hips and narrows toward the knee.
        pinch = np.interp(upper_y, [knee, 0.80, WAIST], [-0.012, 0.002, 0.0065])
        upper = np.stack([body(theta, np.full(COLS, y), p) for y, p in zip(upper_y, pinch)])
        lower_rows = rows - fixed
        length = (knee - (WAIST - g["hem"])) + 0.02 + g["train"] * back
        edge = upper[-1]
        normal = np.stack([np.sin(theta), np.zeros(COLS), np.cos(theta)], axis=-1)
        direction = normal * math.sin(phi) + np.array([0, -1, 0]) * math.cos(phi)
        t = (np.arange(1, lower_rows + 1) / lower_rows)[:, None, None]
        lower = edge[None] + direction[None] * t * length[None, :, None]
        return np.concatenate([upper, lower]), fixed
    waist = body(theta, np.full(COLS, WAIST), 0.0065)
    normal = np.stack([np.sin(theta), np.zeros(COLS), np.cos(theta)], axis=-1)
    direction = normal * math.sin(phi) + np.array([0, -1, 0]) * math.cos(phi)
    up = normal * math.cos(phi) + np.array([0, 1, 0]) * math.sin(phi)
    length = g["hem"] * 1.03 + g["train"] * back
    t = s[:, None, None]
    grid = waist[None] + direction[None] * t * length[None, :, None]
    if g["pleats"]:
        ramp = np.clip(s * 3.0, 0, 1)[:, None, None]
        wave = np.cos(theta * g["pleats"])[None, :, None]
        grid = grid + up[None] * wave * ramp * g["depth"] * 0.5 * (0.35 + 0.65 * t)
    return grid, 2


def petticoat(g, rows=40):
    """What the skirt rests on. Its shape decides the silhouette."""
    theta = angles(96)
    hem_y = WAIST - g["hem"]
    floor_y = max(hem_y, 0.0) + 0.02
    top = g["knee"] if g["skirt"] == "mermaid" else WAIST - 0.02
    y = np.linspace(top, floor_y, rows)
    t = (top - y) / (top - floor_y)
    start = np.interp(top, _Y, _W) - 0.008
    r = start + (g["hoop"] - start) * np.sin(t * math.pi / 2) ** (0.75 if g["hoop"] > 0.45 else 1.1)
    body_w = np.interp(y, _Y, _W) + 0.001
    body_d = np.interp(y, _Y, _D) + 0.001
    w = np.maximum(r, body_w)
    d = np.maximum(r * 0.94, body_d)
    return np.stack([w[:, None] * np.sin(theta), np.broadcast_to(y[:, None], (rows, 96)), d[:, None] * np.cos(theta)], axis=-1)


def arm(side, t):
    """Centre line of a relaxed arm, from shoulder to wrist."""
    # The first stretch tucks into the shoulder, which makes a rounded sleeve cap.
    tuck = np.clip(1 - t / 0.11, 0, 1) ** 1.6
    x = side * (0.150 + 0.070 * t + 0.012 * np.sin(t * math.pi) - 0.046 * tuck)
    y = 1.392 - 0.560 * t + 0.006 * tuck
    z = -0.012 + 0.060 * t ** 1.8
    return np.stack([x, y, z], axis=-1)


def sleeve(side, kind, rows=60, cols=56):
    theta = np.arange(cols) / cols * TAU
    t = np.linspace(0, 1, rows)
    centre = arm(side, t)
    tangent = np.gradient(centre, axis=0)
    tangent /= np.linalg.norm(tangent, axis=1, keepdims=True)
    forward = np.array([0.0, 0.0, 1.0])
    out = np.cross(tangent, forward) * -side
    out /= np.linalg.norm(out, axis=1, keepdims=True)
    fwd = np.cross(out, tangent) * 1.0
    radius = np.interp(t, [0, 0.035, 0.10, 0.45, 0.55, 1.0], [0.032, 0.044, 0.051, 0.042, 0.041, 0.031])
    wrinkle = 0.0022 * np.sin(t[:, None] * 46 + np.sin(theta) * 1.8) * np.exp(-((t[:, None] - 0.5) / 0.13) ** 2)
    fold = np.zeros((rows, cols))
    if kind == "bell":
        flare = np.clip((t - 0.42) / 0.58, 0, 1) ** 1.35
        radius = radius + flare * 0.092
        fold = flare[:, None] * 0.020 * np.cos(theta * 7 + 0.6)
    r = radius[:, None] + wrinkle + fold
    grid = centre[:, None] + r[..., None] * (out[:, None] * np.cos(theta)[None, :, None] + fwd[:, None] * np.sin(theta)[None, :, None])
    return outward(grid, centre)


def outward(grid, centre):
    """Makes sure a tube faces out. A tube that faces in is lit from the wrong side."""
    facing = np.sum(normals(grid) * (grid - centre[:, None]), axis=-1).mean()
    return grid if facing > 0 else np.roll(grid[:, ::-1], 1, 1)


def shoulder_band(rows=26):
    """Off-the-shoulder drape."""
    theta = angles()
    t = np.linspace(0, 1, rows)[:, None]
    side = np.abs(np.sin(theta)) ** 2.2
    y = 1.318 + 0.048 * side - t * (0.078 + 0.030 * side)
    base = body(np.broadcast_to(theta, y.shape), y, 0.0)
    out = np.stack([np.sin(theta), np.zeros(COLS), np.cos(theta)], axis=-1)
    puff = 0.013 + 0.040 * side + 0.012 * np.sin(t * math.pi) + 0.0045 * np.cos(t * 19 + np.sin(theta * 3) * 1.4)
    return base + out[None] * puff[..., None]


def veil_start(rows=96, cols=120):
    """Open cloth gathered on the back of the brass hoop at head height."""
    u = np.linspace(-1, 1, cols)
    angle = math.pi + u * 1.45
    ring = np.stack([0.088 * np.sin(angle), np.full(cols, 1.735), 0.100 * np.cos(angle)], axis=-1)
    s = np.linspace(0, 1, rows)[:, None, None]
    spread = math.pi + u * 1.55
    direction = np.stack([np.sin(spread) * 0.80, np.full(cols, -0.60), np.cos(spread) * 0.80], axis=-1)
    length = 1.95 + 0.75 * np.exp(-((u / 0.55) ** 2))
    wave = 0.045 * np.cos(u * 34)[None, :, None] * np.clip(s * 2.5, 0, 1) * np.array([0, 1, 0])
    return ring[None] + direction[None] * s * length[None, :, None] + wave


# Blender ---------------------------------------------------------------------
def to_blender(points):
    p = np.asarray(points).reshape(-1, 3)
    return np.stack([p[:, 0], -p[:, 2], p[:, 1]], axis=-1)


def from_blender(points):
    return np.stack([points[:, 0], points[:, 2], -points[:, 1]], axis=-1)


def faces(rows, cols, closed=True):
    r, c = np.meshgrid(np.arange(rows - 1), np.arange(cols if closed else cols - 1), indexing="ij")
    n = (c + 1) % cols
    return np.stack([r * cols + c, (r + 1) * cols + c, (r + 1) * cols + n, r * cols + n], axis=-1).reshape(-1, 4)


def add_mesh(name, grid, closed=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(to_blender(grid).tolist(), [], faces(*grid.shape[:2], closed).tolist())
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def add_collider(obj, friction=5.0, outer=0.004):
    obj.modifiers.new("Collision", "COLLISION")
    obj.collision.thickness_outer = outer
    obj.collision.cloth_friction = friction


def simulate(grid, pinned_rows, colliders, frames, stiff, closed=True, mass=0.18):
    cloth_obj = add_mesh("cloth", grid, closed)
    rows, cols = grid.shape[:2]
    group = cloth_obj.vertex_groups.new(name="pin")
    group.add(list(range(pinned_rows * cols)), 1.0, "REPLACE")
    modifier = cloth_obj.modifiers.new("Cloth", "CLOTH")
    settings = modifier.settings
    settings.quality = 7
    settings.mass = mass
    settings.air_damping = 1.6
    settings.tension_stiffness = settings.compression_stiffness = 18
    settings.shear_stiffness = 8
    settings.bending_stiffness = stiff
    settings.tension_damping = settings.compression_damping = 8
    settings.shear_damping = 8
    settings.bending_damping = 0.6
    settings.vertex_group_mass = "pin"
    modifier.collision_settings.distance_min = 0.006
    modifier.collision_settings.collision_quality = 3
    modifier.collision_settings.use_self_collision = False
    modifier.point_cache.frame_end = frames
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = 1, frames
    for collider in colliders:
        add_collider(collider)
    started = time.time()
    for frame in range(1, frames + 1):
        scene.frame_set(frame)
    evaluated = cloth_obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    points = np.empty(rows * cols * 3, dtype=np.float32)
    evaluated.data.vertices.foreach_get("co", points)
    print(f"  simulated {frames} frames in {time.time() - started:.0f}s", flush=True)
    return from_blender(points.reshape(-1, 3)).reshape(grid.shape)


def relax(grid, passes, start=3, closed=True):
    """Light smoothing that removes solver noise but keeps the folds."""
    for _ in range(passes):
        around = (np.roll(grid, 1, 1) + np.roll(grid, -1, 1)) / 2
        if not closed:
            around[:, 0], around[:, -1] = grid[:, 0], grid[:, -1]
        down = grid.copy()
        down[1:-1] = (grid[:-2] + grid[2:]) / 2
        grid = np.concatenate([grid[:start], (grid * 0.5 + around * 0.25 + down * 0.25)[start:]])
    grid[..., 1] = np.maximum(grid[..., 1], 0.004)
    return grid


def normals(grid, closed=True):
    if closed:
        du = np.roll(grid, -1, 1) - np.roll(grid, 1, 1)
    else:
        du = np.gradient(grid, axis=1)
    n = np.cross(np.gradient(grid, axis=0), du)
    return n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-9)


def occlusion(pieces, rays=22, reach=0.40):
    """Baked shade for the depth of the folds."""
    verts, polys, base = [], [], 0
    for piece in pieces:
        grid = piece["grid"]
        verts.append(grid.reshape(-1, 3))
        polys.append(faces(*grid.shape[:2], piece["closed"]) + base)
        base += verts[-1].shape[0]
    tree = BVHTree.FromPolygons([Vector(v) for v in np.concatenate(verts)], np.concatenate(polys).tolist())
    i = np.arange(rays) + 0.5
    z = 1 - i / rays
    ring = np.sqrt(1 - z * z)
    spin = i * math.pi * (1 + 5 ** 0.5)
    sphere = np.stack([ring * np.cos(spin), ring * np.sin(spin), z], axis=-1)
    for piece in pieces:
        points = piece["grid"].reshape(-1, 3)
        n = normals(piece["grid"], piece["closed"]).reshape(-1, 3)
        helper = np.where(np.abs(n[:, 1:2]) < 0.9, np.array([[0.0, 1, 0]]), np.array([[1.0, 0, 0]]))
        tangent = np.cross(helper, n)
        tangent /= np.maximum(np.linalg.norm(tangent, axis=1, keepdims=True), 1e-9)
        other = np.cross(n, tangent)
        shade = np.empty(len(points))
        for k in range(len(points)):
            rays_k = sphere[:, 0:1] * tangent[k] + sphere[:, 1:2] * other[k] + sphere[:, 2:3] * n[k]
            origin = Vector(points[k] + n[k] * 0.004)
            hidden = 0.0
            for ray in rays_k:
                distance = tree.ray_cast(origin, Vector(ray), reach)[3]
                if distance is not None:
                    hidden += 1 - distance / reach
            shade[k] = 1 - hidden / rays
        piece["shade"] = shade


def save(name, pieces):
    OUT.mkdir(parents=True, exist_ok=True)
    blob, entries = bytearray(), []
    for piece in pieces:
        grid = piece["grid"]
        low, high = grid.reshape(-1, 3).min(0), grid.reshape(-1, 3).max(0)
        span = np.maximum(high - low, 1e-6)
        packed = np.round((grid - low) / span * 65535).astype("<u2")
        shade = np.round(np.clip(piece["shade"], 0, 1) * 255).astype("u1")
        entries.append(dict(
            name=piece["name"], rows=grid.shape[0], cols=grid.shape[1], closed=piece["closed"], at=len(blob),
            low=[round(float(v), 6) for v in low], span=[round(float(v), 6) for v in span],
        ))
        blob += packed.tobytes() + shade.tobytes()
        blob += b"\0" * (-len(blob) % 4)
    (OUT / f"{name}.gown").write_bytes(bytes(blob))
    manifest_path = OUT / "models.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}
    manifest[name] = entries
    manifest_path.write_text(json.dumps(manifest, separators=(",", ":"), sort_keys=True))
    print(f"  saved {name}: {len(blob) / 1024:.0f} KB", flush=True)


def saved_grid(name, piece):
    entry = next(e for e in json.loads((OUT / "models.json").read_text())[name] if e["name"] == piece)
    count = entry["rows"] * entry["cols"] * 3
    packed = np.frombuffer((OUT / f"{name}.gown").read_bytes(), "<u2", count, entry["at"])
    return (packed.reshape(entry["rows"], entry["cols"], 3) / 65535 * entry["span"] + entry["low"])


def form_grid(low, high, rows, offset):
    theta = angles(96)
    y = np.linspace(high, low, rows)
    return np.stack([body(theta, np.full(96, v), offset) for v in y])


def floor():
    size = 6
    return add_mesh("floor", np.array([[[-size, 0, -size], [size, 0, -size]], [[-size, 0, size], [size, 0, size]]], dtype=float), closed=False)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_gown(name):
    g = GOWNS[name]
    print(f"{name}", flush=True)
    reset()
    skirt = saved_grid(name, "skirt") if KEEP else None
    if skirt is None:
        start, pinned = skirt_start(g)
        frames = 110 if g["train"] else 85
        dropped = simulate(start, pinned, [add_mesh("petticoat", petticoat(g)), floor()], frames, g["stiff"])
        skirt = relax(dropped, 3, pinned)
    pieces = [
        dict(name="skirt", grid=skirt, closed=True),
        dict(name="bodice", grid=bodice(g), closed=True),
    ]
    kind = g.get("sleeves")
    if kind == "band":
        pieces.append(dict(name="band", grid=shoulder_band(), closed=True))
    elif kind:
        pieces += [dict(name=f"sleeve{s}", grid=sleeve(v, kind), closed=True) for s, v in (("L", -1), ("R", 1))]
    form = dict(name="form", grid=form_grid(0.95, 1.56, 60, -0.002), closed=True)
    occlusion(pieces + [form])
    save(name, pieces)


def make_form():
    piece = dict(name="form", grid=form_grid(0.90, 1.56, 90, -0.002), closed=True)
    occlusion([piece])
    save("form", [piece])


def make_veil():
    print("veil", flush=True)
    reset()
    hull = dict(GOWNS["yasmin"], hoop=0.50)
    colliders = [add_mesh("petticoat", petticoat(hull)), add_mesh("form", form_grid(0.95, 1.56, 50, 0.012)), floor()]
    grid = simulate(veil_start(), 1, colliders, 130, 0.05, closed=False, mass=0.08)
    piece = dict(name="veil", grid=relax(grid, 3, 1, closed=False), closed=False)
    piece["shade"] = np.ones(piece["grid"].shape[:2]).reshape(-1)
    save("veil", [piece])


if __name__ == "__main__":
    wanted = [a for a in sys.argv[sys.argv.index("--") + 1:] if a != "--keep"] if "--" in sys.argv else []
    for target in wanted or ["form", "veil", *GOWNS]:
        if target == "form":
            make_form()
        elif target == "veil":
            make_veil()
        else:
            make_gown(target)
