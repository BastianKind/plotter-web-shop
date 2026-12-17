# Builds pen-holder-v4.stl (v1 backplate without the pen rings + spring tower)
# and pen-holder-v4-sled.stl. Needs OpenSCAD and: pip install trimesh manifold3d scipy networkx
import os, subprocess, sys, trimesh
from trimesh.creation import box

V1 = sys.argv[1] if len(sys.argv) > 1 else "obj_3_Assembly.stl"  # v1 "Assembly" STL from MakerWorld 3023537
OPENSCAD = os.environ.get("OPENSCAD", r"C:\Program Files\OpenSCAD\openscad.exe")
PLATE_Y = 144.1
run = lambda part, out: subprocess.run([OPENSCAD, "-D", f'part="{part}"', "-o", out, "pen-holder-v4.scad"], check=True)

run("tower", "tower.stl")
run("sled", "pen-holder-v4-sled.stl")
run("pin", "pen-holder-v4-pin.stl")

v1 = trimesh.load(V1); v1.merge_vertices()
front = box(bounds=[[130, PLATE_Y + 0.2, -1], [230, 200, 60]])   # v1 pen rings and their foot
plate = trimesh.boolean.difference([v1, front], engine="manifold")
tower = trimesh.load("tower.stl"); tower.merge_vertices()
out = trimesh.boolean.union([plate, tower], engine="manifold")
out.export("pen-holder-v4.stl")
sled = trimesh.load("pen-holder-v4-sled.stl")
for n, m in [("holder", out), ("sled", sled)]:
    print(n, "watertight", m.is_watertight, "bodies", len(m.split()), "size", (m.bounds[1] - m.bounds[0]).round(1).tolist())
