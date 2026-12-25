"""Builds every 3D model of the game and exports public/models/art.glb.

Run with `python art/build.py` after `pip install bpy`, or in Blender with
`blender --background --python art/build.py`. Add a path ending in .png to also
render a contact sheet. Models face -Y, which becomes +Z in the game. Bodies are
measured in torsos, like the game itself.
"""

import math
import random
import sys
from pathlib import Path

import bpy  # Provides the two below, so it must come first.
import bmesh
from mathutils import Vector

OUT = Path(__file__).resolve().parent.parent / "public/models/art.glb"

COLORS = {
    # Recoloured in the game, by these names.
    "shirt": "#ffcf5a", "pants": "#34406b", "skin": "#f3bf96",
    "hair": "#5a3420", "dark": "#241c2c", "white": "#ffffff", "pink": "#f58fa8",
    "red": "#d8423c", "orange": "#ff9a2e", "yellow": "#ffd84a", "gold": "#ffc531",
    "brown": "#8a5a3a", "tan": "#e8bd8c", "bear": "#a9713f", "grey": "#cfd3dc",
    "navy": "#2c3553", "mane": "#c8641e", "lion": "#f4b64a", "flamingo": "#ff8fb0",
    "rock": "#6d6472", "basalt": "#4a3b46", "lava": "#ff5a14", "wood": "#9a6a3f",
    "bark": "#6b4528", "leaf": "#4fae4a", "leaf2": "#7ccb52", "rope": "#d9b878",
    "paint": "#e8483f", "steel": "#8d96a8", "window": "#ffe9a8", "glass": "#26344f",
    "dino": "#58b84a", "belly": "#d9e8a0", "sand": "#c99a5b", "stone": "#a39a8c", "blue": "#2f7de0",
    "flame": "#ffb02e",
    "mole": "#8b6a5c", "soil": "#6b4a33", "pit": "#1f1512",
    "melonrind": "#2f8f45", "melon": "#ff4f62", "peel": "#ff9420", "pulp": "#ffc061", "kiwirind": "#8a6b43",
    "kiwi": "#8fd14a", "applerind": "#e0352f", "apple": "#fff3cf", "plumrind": "#6a3a9e", "plum": "#e8a24a",
}
# "window" is lit by the game at night.
GLOW = {"lava": 1.0, "flame": 1.5}
METAL = {"gold", "steel"}


def material(name):
    found = bpy.data.materials.get(name)
    if found:
        return found
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    code = COLORS[name].lstrip("#")
    srgb = [int(code[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    linear = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    shader.inputs["Base Color"].default_value = (*linear, 1)
    shader.inputs["Roughness"].default_value = 0.25 if name in METAL else 0.6
    shader.inputs["Metallic"].default_value = 0.9 if name in METAL else 0
    if name in GLOW:
        shader.inputs["Emission Color"].default_value = (*linear, 1)
        shader.inputs["Emission Strength"].default_value = GLOW[name]
    return mat


def finish(mat, at=(0, 0, 0), scale=(1, 1, 1), turn=(0, 0, 0), smooth=True):
    """Places the shape that was just added and gives it a material."""
    obj = bpy.context.object
    obj.location = at
    obj.scale = scale if isinstance(scale, tuple) else (scale,) * 3
    obj.rotation_euler = [math.radians(a) for a in turn]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    obj.data.materials.append(material(mat))
    if smooth:
        bpy.ops.object.shade_smooth()
    return obj


def ball(mat, at=(0, 0, 0), scale=1.0, turn=(0, 0, 0), detail=24):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=detail, ring_count=detail * 2 // 3)
    return finish(mat, at, scale, turn)


def cone(mat, at, bottom, top, height, turn=(0, 0, 0), sides=20):
    bpy.ops.mesh.primitive_cone_add(vertices=sides, radius1=bottom, radius2=top, depth=height)
    obj = finish(mat, at, turn=turn, smooth=False)
    bpy.ops.object.shade_auto_smooth(angle=math.radians(50))
    apply_modifiers(obj)
    return obj


def block(mat, at, size, bevel=0.05, turn=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1)
    obj = finish(mat, (0, 0, 0), size, smooth=False)
    modifier = obj.modifiers.new("bevel", "BEVEL")
    modifier.width, modifier.segments = bevel, 3 if bevel > 0.04 else 1
    apply_modifiers(obj)
    obj.location = at
    obj.rotation_euler = [math.radians(a) for a in turn]
    bpy.ops.object.transform_apply()
    bpy.ops.object.shade_auto_smooth(angle=math.radians(50))
    apply_modifiers(obj)
    return obj


def tube(mat, points, radius):
    curve = bpy.data.curves.new("tube", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth, curve.bevel_resolution, curve.use_fill_caps = radius, 3, True
    line = curve.splines.new("NURBS")
    line.points.add(len(points) - 1)
    for point, p in zip(line.points, points):
        point.co = (*p, 1)
    line.use_endpoint_u, line.order_u, line.resolution_u = True, 3, 6
    obj = bpy.data.objects.new("tube", curve)
    bpy.context.collection.objects.link(obj)
    select([obj])
    bpy.ops.object.convert(target="MESH")
    return finish(mat)


def lathe(mat, profile, sides=32):
    """Spins a list of (radius, height) around the vertical axis."""
    mesh = bpy.data.meshes.new("lathe")
    rings = [[(r * math.cos(a), r * math.sin(a), z)
              for a in (2 * math.pi * i / sides for i in range(sides))] for r, z in profile]
    faces = [(n * sides + i, n * sides + (i + 1) % sides, (n + 1) * sides + (i + 1) % sides, (n + 1) * sides + i)
             for n in range(len(profile) - 1) for i in range(sides)]
    mesh.from_pydata([v for ring in rings for v in ring], [], faces)
    obj = bpy.data.objects.new("lathe", mesh)
    bpy.context.collection.objects.link(obj)
    select([obj])
    return finish(mat)


def select(objects):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def apply_modifiers(obj):
    select([obj])
    for modifier in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=modifier.name)


def model(name, *parts):
    """Joins the parts into one named object, with its origin at 0."""
    select(list(parts))
    if len(parts) > 1:
        bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = obj.data.name = name
    return obj


def both(make):
    return [make(-1), make(1)]


# Heads: about 0.4 torsos in radius, centred on the origin


def eyes(y=-0.35, x=0.13, z=0.05, size=0.05):
    parts = both(lambda s: ball("dark", (s * x, y, z), (size, size * 0.6, size * 1.25), detail=16))
    parts += both(lambda s: ball("white", (s * x + 0.015, y - size * 0.55, z + size * 0.5), size * 0.33, detail=8))
    return parts


def smile(y=-0.38, z=-0.12, width=0.12, drop=0.06):
    return tube("dark", [(-width, y + 0.02, z), (-width / 2, y - 0.01, z - drop), (width / 2, y - 0.01, z - drop),
                         (width, y + 0.02, z)], 0.014)


def kid():
    tuft = [ball("hair", (x, -0.26, 0.31 + z), (0.12, 0.1, 0.08), (0, x * 90, 0), 12)
            for x, z in ((-0.18, -0.03), (-0.04, 0.02), (0.1, 0.01), (0.21, -0.05))]
    return [ball("skin", scale=(0.39, 0.38, 0.4)), ball("hair", (0, 0.06, 0.07), (0.42, 0.4, 0.4)), *tuft,
            *both(lambda s: ball("skin", (s * 0.4, -0.02, -0.02), (0.06, 0.08, 0.1), detail=12)),
            ball("skin", (0, -0.39, -0.04), 0.045, detail=12), *eyes(-0.355), smile(-0.375),
            *both(lambda s: ball("pink", (s * 0.22, -0.31, -0.1), (0.06, 0.03, 0.04), detail=12))]


def monkey():
    return [ball("brown", scale=0.4), *both(lambda s: ball("brown", (s * 0.42, 0, 0.02), (0.15, 0.07, 0.16))),
            *both(lambda s: ball("tan", (s * 0.42, -0.04, 0.02), (0.1, 0.05, 0.11))),
            *both(lambda s: ball("tan", (s * 0.12, -0.2, 0.08), (0.17, 0.2, 0.18))),
            ball("tan", (0, -0.24, -0.13), (0.27, 0.2, 0.18)), *eyes(-0.385, 0.11, 0.09),
            *both(lambda s: ball("dark", (s * 0.035, -0.435, -0.07), 0.015, detail=8)), smile(-0.425, -0.14)]


def penguin():
    return [ball("navy", scale=0.4), *both(lambda s: ball("white", (s * 0.13, -0.16, 0.0), (0.2, 0.24, 0.26))),
            *eyes(-0.385, 0.14, 0.06), cone("orange", (0, -0.46, -0.05), 0.1, 0.01, 0.2, (90, 0, 0)),
            *both(lambda s: ball("pink", (s * 0.24, -0.31, -0.08), (0.05, 0.03, 0.035), detail=12))]


def rabbit():
    ears = both(lambda s: ball("white", (s * 0.15, 0.03, 0.6), (0.09, 0.06, 0.32), (0, s * 10, 0)))
    ears += both(lambda s: ball("pink", (s * 0.15, -0.015, 0.6), (0.05, 0.03, 0.24), (0, s * 10, 0)))
    return [ball("white", scale=0.39), *ears, *both(lambda s: ball("white", (s * 0.08, -0.34, -0.12), (0.1, 0.09, 0.08))),
            ball("pink", (0, -0.42, -0.06), (0.045, 0.03, 0.035), detail=12), *eyes(-0.35, 0.15, 0.07),
            block("white", (0, -0.4, -0.215), (0.09, 0.02, 0.09), 0.008)]


def round_eared(fur, muzzle):
    return [ball(fur, scale=0.4), *both(lambda s: ball(fur, (s * 0.29, 0.02, 0.31), (0.14, 0.09, 0.14))),
            *both(lambda s: ball(muzzle, (s * 0.29, -0.05, 0.31), (0.08, 0.05, 0.08))),
            ball(muzzle, (0, -0.31, -0.1), (0.19, 0.14, 0.14)),
            ball("dark", (0, -0.44, -0.04), (0.055, 0.035, 0.04), detail=12), smile(-0.44, -0.13, 0.07, 0.035)]


def bear():
    return [*round_eared("bear", "tan"), *eyes(-0.355, 0.14, 0.08)]


def panda():
    head = [ball("white", scale=0.4), *both(lambda s: ball("dark", (s * 0.29, 0.02, 0.31), (0.14, 0.09, 0.14))),
            ball("white", (0, -0.31, -0.1), (0.19, 0.14, 0.14)),
            ball("dark", (0, -0.44, -0.04), (0.055, 0.035, 0.04), detail=12), smile(-0.44, -0.13, 0.07, 0.035)]
    head += both(lambda s: ball("dark", (s * 0.15, -0.31, 0.07), (0.095, 0.08, 0.12), (0, s * 25, 0)))
    head += both(lambda s: ball("white", (s * 0.145, -0.38, 0.09), 0.04, detail=12))
    return head + both(lambda s: ball("dark", (s * 0.14, -0.412, 0.09), 0.02, detail=8))


def lion():
    mane = [ball("mane", (math.cos(a) * 0.38, 0.08, math.sin(a) * 0.38), (0.16, 0.13, 0.16), detail=12)
            for a in (2 * math.pi * i / 13 for i in range(13))]
    return [*mane, ball("mane", (0, 0.12, 0), 0.4), *round_eared("lion", "white"), *eyes(-0.355, 0.14, 0.08)]


def duck():
    return [ball("yellow", scale=0.39), ball("orange", (0, -0.42, -0.05), (0.18, 0.17, 0.045)),
            ball("orange", (0, -0.39, -0.1), (0.14, 0.13, 0.035)), *eyes(-0.34, 0.15, 0.1),
            *[ball("yellow", (x, 0, 0.41), (0.035, 0.05, 0.12), (0, x * 300, 0), 12) for x in (-0.08, 0, 0.08)]]


def flamingo():
    return [ball("flamingo", scale=(0.34, 0.36, 0.38)), *eyes(-0.31, 0.15, 0.08),
            tube("white", [(0, -0.3, 0), (0, -0.48, -0.02), (0, -0.56, -0.1)], 0.085),
            tube("dark", [(0, -0.54, -0.07), (0, -0.59, -0.14), (0, -0.55, -0.24)], 0.066),
            *[ball("flamingo", (x, 0.05, 0.4), (0.04, 0.06, 0.12), (0, x * 300, 0), 12) for x in (-0.07, 0.03)]]


def mole():
    return [ball("mole", scale=(0.42, 0.38, 0.42)), ball("tan", (0, -0.3, -0.1), (0.2, 0.16, 0.14)),
            ball("pink", (0, -0.46, -0.03), (0.085, 0.07, 0.065), detail=16), *eyes(-0.34, 0.15, 0.1, 0.045),
            *both(lambda s: ball("mole", (s * 0.36, 0.02, 0.2), (0.09, 0.06, 0.09), detail=12)),
            *both(lambda s: block("white", (s * 0.035, -0.42, -0.215), (0.06, 0.02, 0.09), 0.008)),
            *both(lambda s: ball("pink", (s * 0.33, -0.26, -0.33), (0.11, 0.08, 0.08), detail=12))]


def burrow():
    """A hole in a wall of earth, facing the player. The hole is one unit wide in radius."""
    lumps = [ball("soil", (math.cos(a) * 1.05, -0.05, math.sin(a) * 1.05), (0.26, 0.2, 0.24), (0, i * 40, 0), 12)
             for i, a in enumerate(2 * math.pi * n / 13 for n in range(13))]
    return [*lumps, ball("pit", (0, 0, 0), (1.05, 0.04, 1.05))]


# Fruit halves: one unit in radius, cut side to +X. Two make a whole one


def half(rind, flesh, *extra, edge=0.9):
    dome = [(math.cos(a), math.sin(a)) for a in (math.pi / 2 * i / 10 for i in range(10))] + [(0.01, 1)]
    parts = [lathe(rind, dome), lathe(rind, [(0.01, 0), (1, 0)]), lathe(flesh, [(0.01, -0.02), (edge, -0.02), (edge, 0.01)]),
             *extra]
    for part in parts:
        part.rotation_euler.y = -math.pi / 2
        select([part])
        bpy.ops.object.transform_apply()
    return parts


def seeds(mat, count, away, size, long=1.7):
    return [ball(mat, (math.cos(a) * away, math.sin(a) * away, -0.03), (size * long, size, 0.02), (0, 0, math.degrees(a)), 8)
            for a in (2 * math.pi * i / count for i in range(count))]


def stem(leaf=True):
    """On the rim, where it ends up on top of a whole fruit."""
    parts = [tube("bark", [(0.9, 0, 0), (1.12, 0, 0.0), (1.25, 0.06, 0.0)], 0.05)]
    return parts + ([ball("leaf", (1.15, 0.2, 0.03), (0.08, 0.2, 0.05), detail=12)] if leaf else [])


def watermelon():
    stripes = [tube("leaf2", [(math.cos(a) * math.cos(b) * 1.0, math.sin(a) * math.cos(b) * 1.0, math.sin(b) * 1.0)
                              for b in (0.02, 0.3, 0.6, 0.9, 1.2, 1.5)], 0.055)
               for a in (2 * math.pi * i / 7 for i in range(7))]
    return half("melonrind", "melon", lathe("white", [(0.01, -0.01), (0.93, -0.01)]), *seeds("dark", 9, 0.55, 0.06),
                *seeds("dark", 4, 0.25, 0.06), *stripes, edge=0.86)


def orange():
    lines = [block("white", (math.cos(a) * 0.42, math.sin(a) * 0.42, -0.025), (0.8, 0.035, 0.02), 0.005, (0, 0, math.degrees(a)))
             for a in (2 * math.pi * i / 8 for i in range(8))]
    return half("peel", "pulp", lathe("white", [(0.01, -0.01), (0.93, -0.01)]), *lines, *stem(), edge=0.87)


def kiwi():
    return half("kiwirind", "kiwi", ball("apple", (0, 0, -0.02), (0.26, 0.26, 0.03)), *seeds("dark", 16, 0.42, 0.045))


def apple():
    return half("applerind", "apple", *seeds("brown", 2, 0.16, 0.08), *stem(), edge=0.93)


def plum():
    return half("plumrind", "plum", ball("brown", (0, 0, 0), (0.36, 0.26, 0.12)), *stem(False), edge=0.93)


# Body: hangs on the joints, so each part has its origin at one of them


def torso():
    """From the hips at 0 to the shoulders at 1."""
    shirt = lathe("shirt", [(0.01, -0.12), (0.26, -0.12), (0.31, 0.0), (0.32, 0.3), (0.36, 0.62), (0.385, 0.88),
                            (0.33, 1.02), (0.2, 1.1), (0.13, 1.13), (0.01, 1.13)])
    shorts = lathe("pants", [(0.01, -0.24), (0.22, -0.24), (0.31, -0.14), (0.325, 0.02), (0.31, 0.06)])
    neck = cone("skin", (0, 0, 1.15), 0.12, 0.12, 0.2)
    for part in (shirt, shorts):
        part.scale.y = 0.66
        select([part])
        bpy.ops.object.transform_apply()
    return [shirt, shorts, neck]


def hand():
    return [ball("skin", (0, 0, 0), (0.12, 0.09, 0.14)), ball("skin", (0.1, -0.02, 0.03), (0.045, 0.045, 0.09), (0, 40, 0), 12)]


def shoe():
    return [ball("red", (0, -0.09, 0.0), (0.13, 0.23, 0.12)), ball("red", (0, 0.03, 0.06), (0.11, 0.12, 0.13)),
            block("white", (0, -0.09, -0.1), (0.25, 0.45, 0.07), 0.03)]


# Props


def football():
    """A real one: 12 dark pentagons and 20 white hexagons."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1)
    bmesh.ops.bevel(bm, geom=bm.verts[:], offset=100 / 3, offset_type="PERCENT", affect="VERTICES", segments=1)
    for face in bm.faces:
        face.material_index = 1 if len(face.verts) == 5 else 0
    bmesh.ops.poke(bm, faces=bm.faces[:])
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=3, use_grid_fill=True)
    for vert in bm.verts:
        vert.co.normalize()
    mesh = bpy.data.meshes.new("football")
    bm.to_mesh(mesh)
    obj = bpy.data.objects.new("football", mesh)
    bpy.context.collection.objects.link(obj)
    select([obj])
    finish("white")
    mesh.materials.append(material("dark"))
    return [obj]


def boulder(mat, seed, rough=0.22, detail=3):
    rng = random.Random(seed)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=detail)
    obj = finish(mat, smooth=False)
    bumps = [(Vector([rng.gauss(0, 1) for _ in range(3)]).normalized(), rng.uniform(-rough, rough)) for _ in range(14)]
    for vert in obj.data.vertices:
        n = vert.co.normalized()
        vert.co = n * (1 + sum(size * max(0, n.dot(way)) ** 6 for way, size in bumps))
        vert.co.z = max(vert.co.z, -0.55)
    return obj


def rock():
    """One unit wide, standing on the ground."""
    big = boulder("rock", 3)
    big.scale, big.location = (0.5, 0.42, 0.42), (0, 0, 0.23)
    small = boulder("rock", 8)
    small.scale, small.location = (0.22, 0.2, 0.2), (0.42, -0.16, 0.11)
    for obj in (big, small):
        select([obj])
        bpy.ops.object.transform_apply()
    return [big, small]


def spike():
    parts = []
    for seed, x, y, height, width in ((1, 0, 0, 1, 0.24), (2, 0.24, 0.1, 0.62, 0.17), (5, -0.22, 0.06, 0.48, 0.16)):
        obj = boulder("basalt", seed, 0.3, 2)
        for vert in obj.data.vertices:
            up = (vert.co.z + 0.55) / 1.55
            vert.co = ((x + vert.co.x * width * (1.25 - up)), y + vert.co.y * width * (1.25 - up), up * height)
        parts.append(obj)
    return parts


def branch():
    """A gate three units wide. The low log is at 1.55, above a crouching head."""
    leaves = [ball("leaf" if i % 2 else "leaf2", (-1.3 + i * 0.29, -0.12 * (-1) ** i, 1.62 + 0.14 * (i % 3)),
                   (0.27, 0.2, 0.16), (15 * (i % 3), 20 * (-1) ** i, 0), 12) for i in range(10)]
    return [*both(lambda s: cone("bark", (s * 1.55, 0, 1.2), 0.19, 0.13, 2.4, (0, 0, 0), 12)),
            cone("wood", (0, 0, 1.75), 0.17, 0.17, 3.3, (0, 90, 0), 14), *leaves,
            *both(lambda s: ball("leaf", (s * 1.55, 0, 2.45), (0.5, 0.45, 0.36)))]


def bridge():
    """One unit of path, three wide."""
    rng = random.Random(4)
    planks = [block("wood", (0, -0.375 + i * 0.25, -0.06), (2.8 + rng.uniform(-0.1, 0.1), 0.215, 0.12), 0.03,
                    (0, rng.uniform(-0.8, 0.8), 0)) for i in range(4)]
    posts = both(lambda s: cone("bark", (s * 1.45, 0, 0.22), 0.07, 0.06, 0.75, sides=10))
    ropes = both(lambda s: tube("rope", [(s * 1.45, -0.5, 0.42), (s * 1.45, -0.25, 0.48), (s * 1.45, 0, 0.55),
                                         (s * 1.45, 0.25, 0.48), (s * 1.45, 0.5, 0.42)], 0.032))
    return [*planks, *posts, *ropes]


def volcano():
    rim = 0.3
    body = lathe("basalt", [(1, 0), (0.82, 0.14), (0.62, 0.42), (0.45, 0.78), (0.34, 1.05), (rim, 1.1), (0.22, 1.04), (0.2, 0.98)], 28)
    rng = random.Random(2)
    for vert in body.data.vertices:
        if 0 < vert.co.z < 1:
            vert.co.x *= 1 + rng.uniform(-0.05, 0.05)
            vert.co.y *= 1 + rng.uniform(-0.05, 0.05)
    flows = [tube("lava", [(math.sin(a) * r, -math.cos(a) * r, z) for r, z in ((0.2, 1.06), (0.33, 1.1), (0.4, 0.92), (0.52, 0.65), (end, low))], w)
             for a, end, low, w in ((0.1, 0.72, 0.3, 0.075), (0.75, 0.62, 0.44, 0.055), (-0.65, 0.66, 0.38, 0.06), (2.6, 0.7, 0.34, 0.06))]
    drops = [ball("lava", at, size, detail=12) for at, size in (((-0.18, 0, 1.4), 0.09), ((0.14, -0.05, 1.55), 0.11), ((0.28, 0, 1.32), 0.06))]
    return [body, ball("lava", (0, 0, 1.02), (0.25, 0.25, 0.09)), *flows, *drops]


def trophy():
    cup = lathe("gold", [(0.01, 0), (0.36, 0), (0.36, 0.1), (0.14, 0.16), (0.08, 0.3), (0.09, 0.42), (0.26, 0.54), (0.4, 0.78),
                         (0.44, 1.12), (0.47, 1.15), (0.44, 1.17), (0.4, 1.1), (0.34, 0.8), (0.01, 0.62)])
    ears = both(lambda s: tube("gold", [(s * 0.42, 0, 1.05), (s * 0.72, 0, 1.08), (s * 0.7, 0, 0.72), (s * 0.33, 0, 0.66)], 0.045))
    base = lathe("bark", [(0.01, -0.16), (0.42, -0.16), (0.4, 0), (0.01, 0)])
    return [cup, *ears, base]


def star():
    bm = bmesh.new()
    points = []
    for i in range(10):
        r, a = (1, 0.5)[i % 2], math.pi / 2 + i * math.pi / 5
        points.append((r * math.cos(a), r * math.sin(a)))
    ring = [[bm.verts.new((x * k, y, z * k)) for x, z in points] for y, k in ((-0.12, 0.92), (0.12, 0.92))]
    front, back = bm.verts.new((0, -0.3, 0)), bm.verts.new((0, 0.3, 0))
    for i in range(10):
        j = (i + 1) % 10
        bm.faces.new((ring[0][i], ring[0][j], front))
        bm.faces.new((ring[1][j], ring[1][i], back))
        bm.faces.new((ring[0][j], ring[0][i], ring[1][i], ring[1][j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("star")
    bm.to_mesh(mesh)
    obj = bpy.data.objects.new("star", mesh)
    bpy.context.collection.objects.link(obj)
    select([obj])
    finish("gold", smooth=False)
    modifier = obj.modifiers.new("bevel", "BEVEL")
    modifier.width, modifier.segments = 0.05, 2
    apply_modifiers(obj)
    return [obj]


def tree():
    crowns = [ball(mat, at, size, detail=16) for mat, at, size in (
        ("leaf", (0, 0, 1.25), (0.62, 0.6, 0.55)), ("leaf2", (0.34, -0.2, 1.05), 0.38),
        ("leaf", (-0.38, -0.1, 1.02), 0.4), ("leaf2", (-0.08, -0.15, 1.68), 0.38))]
    return [cone("bark", (0, 0, 0.42), 0.14, 0.1, 0.85, sides=10), *crowns]


def cloud():
    return [ball("white", at, size, detail=16) for at, size in (
        ((0, 0, 0), (0.55, 0.35, 0.38)), ((0.5, 0, -0.08), (0.4, 0.3, 0.28)), ((-0.5, 0, -0.1), (0.42, 0.3, 0.26)), ((0.2, -0.05, 0.22), 0.32))]


# Runner worlds: a lane is 2.2 wide, and long things start at 0 and run away
# from the camera


def train():
    """One wagon, six units long. Longer trains are several of these."""
    windows = [block("glass", (s * 0.99, 1.1 + i * 1.25, 2.3), (0.06, 0.85, 0.75), 0.02) for i in range(4) for s in (-1, 1)]
    lamps = both(lambda s: ball("window", (s * 0.62, -0.03, 0.95), (0.17, 0.08, 0.17), detail=12))
    wheels = [cone("dark", (s * 0.8, y, 0.3), 0.3, 0.3, 0.16, (0, 90, 0), 14) for s in (-1, 1) for y in (0.9, 1.7, 4.3, 5.1)]
    return [block("paint", (0, 2.95, 1.85), (1.96, 5.8, 2.7), 0.28), block("steel", (0, 2.95, 0.5), (1.7, 5.6, 0.35), 0.06),
            block("white", (0, 2.95, 1.42), (2.0, 5.5, 0.22), 0.02), block("glass", (0, 0.04, 2.35), (1.5, 0.12, 0.95), 0.05),
            block("steel", (0, 2.95, 3.22), (1.2, 4.6, 0.16), 0.05), *windows, *lamps, *wheels]


def ramp():
    """A slope of four units up to a roof two units high, fourteen in all."""
    slope = block("yellow", (0, 2.0, 0.93), (1.9, 4.5, 0.14), 0.03, (26.57, 0, 0))
    stripes = [block("dark", (0, y, y / 2 + 0.02), (1.5, 0.22, 0.05), 0.01, (26.57, 0, 0)) for y in (0.8, 1.6, 2.4, 3.2)]
    legs = [block("steel", (s * 0.8, y, y / 4), (0.12, 0.12, y / 2), 0.02) for s in (-1, 1) for y in (1.8, 3.4)]
    ribs = [block("steel", (s * 0.98, 4.6 + i * 1.1, 1.15), (0.08, 0.16, 1.4), 0.02) for i in range(9) for s in (-1, 1)]
    return [slope, *stripes, *legs, *ribs, block("blue", (0, 9.0, 1.15), (1.92, 9.9, 1.7), 0.06),
            block("steel", (0, 9.0, 0.25), (1.6, 9.6, 0.25), 0.04)]


def barrier():
    """To jump over: about one unit high."""
    boards = [block("white", (0, 0, z), (1.9, 0.12, 0.3), 0.04) for z in (0.42, 0.86)]
    stripes = [block("red", (x, -0.01, z), (0.26, 0.14, 0.3), 0.02, (0, 20, 0)) for z in (0.42, 0.86) for x in (-0.7, -0.1, 0.5)]
    return [*boards, *stripes, *both(lambda s: block("steel", (s * 0.8, 0.05, 0.5), (0.14, 0.14, 1.0), 0.03)),
            *both(lambda s: ball("orange", (s * 0.8, 0, 1.12), 0.14, detail=12))]


def gate():
    """To duck under: the sign hangs at the height of a standing head."""
    stripes = [block("dark", (x, -0.09, 2.35), (0.2, 0.05, 1.0), 0.01, (0, 30, 0)) for x in (-0.65, -0.15, 0.35, 0.85)]
    return [block("yellow", (0, 0, 2.35), (2.1, 0.16, 1.1), 0.06), *stripes,
            *both(lambda s: block("steel", (s * 1.0, 0, 1.45), (0.12, 0.12, 2.9), 0.03))]


def rails():
    """Four units of three tracks."""
    ties = [block("wood", (x, 0.5 + i, -0.06), (1.7, 0.3, 0.1), 0.02) for x in (-2.2, 0, 2.2) for i in range(4)]
    return [*ties, *[block("steel", (x + s * 0.55, 2, 0.03), (0.09, 4.0, 0.1), 0.01) for x in (-2.2, 0, 2.2) for s in (-1, 1)]]


def house(mat, width, depth, height, floors, columns):
    """A block of flats with its lit side towards the tracks on either hand."""
    parts = [block(mat, (0, 0, height / 2), (width, depth, height), 0.05), block("grey", (0, 0, height + 0.1), (width * 1.06, depth * 1.06, 0.2), 0.03)]
    for floor in range(floors):
        z = (floor + 0.6) * height / floors
        for column in range(columns):
            y = ((column + 0.5) / columns - 0.5) * depth
            parts += [block("window", (s * width / 2, y, z), (0.08, depth / columns * 0.5, height / floors * 0.45), 0.01) for s in (-1, 1)]
            x = ((column + 0.5) / columns - 0.5) * width
            parts.append(block("window", (x, -depth / 2, z), (width / columns * 0.5, 0.08, height / floors * 0.45), 0.01))
    return parts


def tower():
    return [*house("blue", 4, 5, 12, 6, 3), cone("red", (0, 0, 13.2), 0.08, 0.04, 2.2, sides=8), ball("lava", (0, 0, 14.3), 0.16, detail=8)]


def flats():
    return [*house("tan", 5, 6, 7, 4, 3), cone("bark", (1.2, 1, 8), 0.7, 0.7, 1.3, sides=14), cone("red", (1.2, 1, 9), 0.85, 0.05, 0.8, sides=14)]


def shop():
    awning = [block("red" if i % 2 else "white", (s * 2.55, -2 + i * 0.8, 1.9), (0.9, 0.8, 0.1), 0.02, (0, s * 20, 0))
              for i in range(6) for s in (-1, 1)]
    return [*house("pink", 4.4, 5, 4.4, 2, 3), *awning]


def lamp():
    return [cone("steel", (0, 0, 2), 0.09, 0.06, 4, sides=8), tube("steel", [(0, 0, 3.9), (0, 0, 4.4), (0.5, 0, 4.5), (0.9, 0, 4.4)], 0.05),
            ball("window", (0.95, 0, 4.3), (0.26, 0.26, 0.14), detail=12)]


def finishline():
    """An arch over all three lanes."""
    flags = [block("dark" if (i + j) % 2 else "white", (-3.6 + i * 0.8, 0, 4.6 + j * 0.5), (0.8, 0.2, 0.5), 0.01) for i in range(10) for j in range(2)]
    return [*flags, *both(lambda s: cone("paint", (s * 4.1, 0, 2.6), 0.24, 0.2, 5.2, sides=14)), *both(lambda s: ball("gold", (s * 4.1, 0, 5.4), 0.36, detail=16))]


def coin():
    """Faces the runner, half a unit across."""
    disc = lathe("gold", [(0.01, -0.05), (0.3, -0.05), (0.32, -0.08), (0.38, -0.08), (0.4, -0.05), (0.4, 0.05), (0.38, 0.08),
                          (0.32, 0.08), (0.3, 0.05), (0.01, 0.05)], 24)
    disc.rotation_euler.x = math.pi / 2
    select([disc])
    bpy.ops.object.transform_apply()
    return [disc, *both(lambda s: ball("yellow", (0, s * 0.05, 0), (0.15, 0.03, 0.2), detail=10))]


def magnet():
    arc = tube("red", [(-0.38, 0, 0.1), (-0.38, 0, -0.25), (0, 0, -0.62), (0.38, 0, -0.25), (0.38, 0, 0.1)], 0.16)
    return [arc, *both(lambda s: cone("white", (s * 0.38, 0, 0.24), 0.165, 0.165, 0.3, sides=16))]


def shield():
    parts = []
    for mat, size, y in (("steel", 0.62, 0.05), ("blue", 0.52, -0.02)):
        parts += [ball(mat, (0, y, 0.12), (size, 0.12, size * 0.85)), cone(mat, (0, y, -0.35), 0.02, size * 0.93, 0.85, sides=24)]
        cone_part = parts[-1]
        cone_part.scale.y = 0.16
        select([cone_part])
        bpy.ops.object.transform_apply()
    mark = star()[0]
    mark.scale, mark.location = (0.28,) * 3, (0, -0.13, 0.08)
    select([mark])
    bpy.ops.object.transform_apply()
    return [*parts, mark]


def rocket():
    """A jetpack, also worn on the back."""
    tanks = both(lambda s: cone("paint", (s * 0.2, 0, 0), 0.17, 0.17, 0.6, sides=18))
    noses = both(lambda s: ball("white", (s * 0.2, 0, 0.3), (0.17, 0.17, 0.22), detail=16))
    pipes = both(lambda s: cone("steel", (s * 0.2, 0, -0.36), 0.15, 0.09, 0.16, sides=16))
    fire = both(lambda s: cone("flame", (s * 0.2, 0, -0.66), 0.01, 0.12, 0.45, sides=12))
    return [*tanks, *noses, *pipes, *fire, block("steel", (0, 0, 0.05), (0.3, 0.16, 0.3), 0.04)]


def dino():
    """A friendly tyrannosaur, about three units tall."""
    teeth = [cone("white", (x, -1.62 + abs(x) * 0.5, 2.42), 0.01, 0.06, 0.16, sides=8) for x in (-0.36, -0.22, -0.08, 0.08, 0.22, 0.36)]
    spines = [cone("orange", (0, y, z), 0.13, 0.01, 0.34, (tilt, 0, 0), 8) for y, z, tilt in
              ((-0.35, 3.3, 0), (0.1, 2.75, -40), (0.5, 2.15, -50), (1.0, 1.65, -45), (1.5, 1.35, -30), (2.0, 1.2, -20))]
    legs = both(lambda s: ball("dino", (s * 0.52, 0.2, 0.85), (0.32, 0.48, 0.55)))
    legs += both(lambda s: cone("dino", (s * 0.55, 0.15, 0.35), 0.2, 0.24, 0.6, sides=14))
    legs += both(lambda s: ball("dino", (s * 0.56, -0.1, 0.12), (0.27, 0.46, 0.14)))
    arms = both(lambda s: tube("dino", [(s * 0.45, -0.5, 1.75), (s * 0.62, -0.85, 1.65), (s * 0.5, -1.0, 1.85)], 0.09))
    eyes_ = both(lambda s: ball("white", (s * 0.36, -0.85, 3.15), 0.2, detail=16)) + both(lambda s: ball("dark", (s * 0.4, -1.02, 3.17), 0.1, detail=12))
    return [ball("dino", (0, 0.1, 1.55), (0.68, 0.85, 0.85)), ball("belly", (0, -0.22, 1.5), (0.52, 0.66, 0.74)),
            ball("dino", (0, -0.35, 2.4), (0.45, 0.5, 0.7)), ball("dino", (0, -0.95, 2.85), (0.56, 0.78, 0.46)),
            ball("belly", (0, -0.95, 2.3), (0.44, 0.66, 0.16)), ball("red", (0, -0.95, 2.44), (0.38, 0.6, 0.08)),
            *both(lambda s: ball("dark", (s * 0.16, -1.68, 3.0), 0.045, detail=8)),
            tube("dino", [(0, 0.6, 1.4), (0, 1.3, 1.1), (0, 2.0, 1.0)], 0.42), tube("dino", [(0, 1.7, 1.02), (0, 2.4, 1.05), (0, 3.1, 1.35)], 0.2),
            *teeth, *spines, *legs, *arms, *eyes_]


def log():
    """To jump over, one lane wide."""
    return [cone("bark", (0, 0, 0.42), 0.42, 0.42, 2.0, (0, 90, 0), 16), *both(lambda s: cone("tan", (s * 1.0, 0, 0.42), 0.34, 0.34, 0.04, (0, 90, 0), 16)),
            cone("bark", (0.4, -0.2, 0.9), 0.13, 0.08, 0.5, (15, 20, 0), 10), ball("leaf2", (0.5, -0.28, 1.16), (0.22, 0.16, 0.12), detail=12),
            ball("leaf", (-0.5, -0.1, 0.82), (0.42, 0.3, 0.1), detail=12)]


def vines():
    """To duck under, one lane wide."""
    leaves = [ball("leaf" if i % 2 else "leaf2", (-0.9 + i * 0.3, -0.1, 2.3 - 0.22 * (i % 3)), (0.24, 0.15, 0.42), detail=12) for i in range(7)]
    return [cone("wood", (0, 0, 2.7), 0.2, 0.2, 2.2, (0, 90, 0), 12), *leaves, *both(lambda s: cone("bark", (s * 1.02, 0, 1.4), 0.12, 0.1, 2.8, sides=10))]


def stonewall():
    """To smash, one lane wide."""
    rng = random.Random(6)
    return [block("stone", ((i - 1) * 0.72 + (0.18 if row % 2 else -0.18), rng.uniform(-0.05, 0.05), 0.36 + row * 0.68), (0.7, 0.7, 0.64), 0.09)
            for row in range(4) for i in range(3)] + [ball("leaf", (0.5, -0.1, 2.75), (0.5, 0.4, 0.15), detail=12), ball("red", (0, -0.36, 1.5), (0.4, 0.08, 0.4), detail=16),
            ball("yellow", (0, -0.42, 1.5), (0.2, 0.06, 0.2), detail=12)]


def boulders():
    """A pile that fills a lane."""
    parts = []
    for seed, at, size in ((3, (-0.35, 0.2, 0.6), 0.78), (8, (0.45, 0, 0.55), 0.68), (5, (0.05, 0.1, 1.45), 0.7), (9, (0, -0.5, 0.35), 0.45)):
        obj = boulder("stone", seed)
        obj.scale, obj.location = (size,) * 3, at
        select([obj])
        bpy.ops.object.transform_apply()
        parts.append(obj)
    return [*parts, ball("leaf2", (0.1, 0, 2.1), (0.42, 0.36, 0.12), detail=12)]


def meteor():
    """Radius one. Rolls in the jungle and floats in space."""
    rng = random.Random(12)
    obj = boulder("rock", 21, 0.16)
    for vert in obj.data.vertices:
        vert.co = vert.co.normalized() * rng.uniform(0.93, 1.04)
    craters = [ball("basalt", Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized() * 0.86, 0.24, detail=12) for _ in range(9)]
    return [obj, *craters]


def palm():
    leaves = []
    for i in range(7):
        a = 2 * math.pi * i / 7
        leaf = ball("leaf" if i % 2 else "leaf2", scale=(0.95, 0.24, 0.06), detail=12)
        leaf.location, leaf.rotation_euler = (0.55 + math.cos(a) * 0.75, math.sin(a) * 0.75, 4.05), (0, 0.45, a)
        select([leaf])
        bpy.ops.object.transform_apply()
        leaves.append(leaf)
    return [tube("bark", [(0, 0, -0.2), (0.05, 0, 1.4), (0.25, 0, 2.8), (0.55, 0, 4.1)], 0.17), *leaves,
            *[ball("wood", (0.55 + x, y, 3.9), 0.14, detail=10) for x, y in ((-0.18, -0.1), (0.15, -0.16), (0, 0.18))]]


def fern():
    return [ball("leaf" if i % 2 else "leaf2", (math.cos(a) * 0.42, math.sin(a) * 0.42, 0.42), (0.6, 0.15, 0.08), (0, -40, math.degrees(a)), 10)
            for i, a in ((i, 2 * math.pi * i / 8) for i in range(8))]


def trail():
    """Four units of jungle path."""
    rng = random.Random(5)
    stones = [ball("tan", (rng.uniform(-3.1, 3.1), rng.uniform(0.2, 3.8), -0.03), (rng.uniform(0.25, 0.5), rng.uniform(0.2, 0.4), 0.05), detail=10) for _ in range(9)]
    edges = [ball("leaf" if i % 2 else "leaf2", (s * (3.65 + 0.15 * (i % 2)), 0.33 + i * 0.67, 0.05), (0.34, 0.45, 0.24), detail=8) for i in range(6) for s in (-1, 1)]
    return [block("sand", (0, 2, -0.1), (7.2, 4.02, 0.2), 0.01), *stones, *edges]


def planet():
    """Radius one, with a ring."""
    ring = lathe("gold", [(1.4, 0), (1.9, 0.015), (1.4, 0.03)], 48)
    ring.rotation_euler = (0.35, 0.3, 0)
    select([ring])
    bpy.ops.object.transform_apply()
    return [ball("paint", detail=36), ring]


MODELS = [kid, monkey, penguin, rabbit, bear, lion, panda, duck, flamingo, torso, hand, shoe,
          football, rock, spike, branch, bridge, volcano, trophy, star, tree, cloud,
          train, ramp, barrier, gate, rails, tower, flats, shop, lamp, finishline, coin, magnet, shield, rocket,
          dino, log, vines, stonewall, boulders, meteor, palm, fern, trail, planet, mole, burrow,
          watermelon, orange, kiwi, apple, plum]


def contact_sheet(objects, path):
    scene = bpy.context.scene
    for i, obj in enumerate(objects):
        size = max(obj.dimensions)
        obj.scale = (1.5 / size,) * 3
        middle = sum((Vector(c) for c in obj.bound_box), Vector()) / 8
        obj.location = Vector(((i % 8) * 2 - 7, 0, 6 - (i // 8) * 2)) - middle * obj.scale.x
        obj.rotation_euler.z = 0.45
    scene.world = bpy.data.worlds.new("sheet")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.65, 0.8, 1)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.rotation_euler = 3, (0.8, 0.3, 0.4)
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.type, camera.data.ortho_scale = "ORTHO", 16.4
    camera.location, camera.rotation_euler = (0, -20, 3), (math.radians(82), 0, 0)
    for obj in (sun, camera):
        scene.collection.objects.link(obj)
    scene.camera = camera
    scene.render.engine, scene.cycles.samples = "CYCLES", 12
    scene.render.resolution_x, scene.render.resolution_y = 1400, 1240
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    objects = [model(make.__name__, *make()) for make in MODELS]
    select(objects)
    bpy.ops.export_scene.gltf(filepath=str(OUT), export_format="GLB", use_selection=True, export_texcoords=False)
    print(f"{OUT.name}: {OUT.stat().st_size // 1024} KB")
    if sys.argv[-1].endswith(".png"):
        contact_sheet(objects, sys.argv[-1])


main()
