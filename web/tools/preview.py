"""Quick contact sheet of generated gowns: front and three-quarter back views.

    blender -b --factory-startup --python web/tools/preview.py -- out.png gown [gown ...]
"""
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np

MODELS = Path(__file__).resolve().parent.parent / "public" / "models"
out, *names = sys.argv[sys.argv.index("--") + 1:]
manifest = json.loads((MODELS / "models.json").read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def material(name, color, roughness):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    shader = m.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    return m


cloth, linen = material("cloth", (0.75, 0.72, 0.66), 0.42), material("linen", (0.30, 0.24, 0.20), 0.9)


def load(name, at, turn):
    blob = (MODELS / f"{name}.gown").read_bytes()
    for e in manifest[name]:
        n = e["rows"] * e["cols"]
        p = np.frombuffer(blob, "<u2", n * 3, e["at"]).reshape(-1, 3) / 65535 * e["span"] + e["low"]
        x = p[:, 0] * math.cos(turn) + p[:, 2] * math.sin(turn) + at
        z = -p[:, 0] * math.sin(turn) + p[:, 2] * math.cos(turn)
        rows, cols = e["rows"], e["cols"]
        r, c = np.meshgrid(np.arange(rows - 1), np.arange(cols if e["closed"] else cols - 1), indexing="ij")
        q = np.stack([r * cols + c, (r + 1) * cols + c, (r + 1) * cols + (c + 1) % cols, r * cols + (c + 1) % cols], -1).reshape(-1, 4)
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(np.stack([x, -z, p[:, 1]], -1).tolist(), [], q.tolist())
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        obj = bpy.data.objects.new(name, mesh)
        obj.data.materials.append(linen if name == "form" else cloth)
        scene.collection.objects.link(obj)


step = 1.75
for i, name in enumerate(names):
    for k, turn in enumerate((0.35, math.pi - 0.7)):
        at = (i * 2 + k) * step
        load(name, at, turn)
        load("form", at, turn)
count = len(names) * 2
middle = (count - 1) * step / 2
bpy.ops.mesh.primitive_plane_add(size=60, location=(middle, 0, 0))
bpy.context.object.data.materials.append(material("floor", (0.30, 0.36, 0.30), 0.9))
bpy.ops.object.light_add(type="AREA", location=(middle - 4, -5, 5))
bpy.context.object.data.energy, bpy.context.object.data.size = 900, 3
bpy.context.object.rotation_euler = (0.9, 0, -0.65)
world = bpy.data.worlds.new("w")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.45, 0.50, 0.47, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.5
bpy.ops.object.camera_add(location=(middle, -14, 1.5), rotation=(math.radians(87), 0, 0))
scene.camera = bpy.context.object
scene.camera.data.type = "ORTHO"
scene.camera.data.ortho_scale = count * step + 0.4
scene.render.engine = "CYCLES"
scene.cycles.samples = 20
scene.render.resolution_x, scene.render.resolution_y = 380 * count, 440
scene.view_settings.view_transform = "AgX"
scene.render.filepath = str(Path(out).resolve())
bpy.ops.render.render(write_still=True)
