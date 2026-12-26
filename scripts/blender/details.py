# Rebuilds the parts of the Nexia GLE v3 model that were flat photos as real 3D, on the car's own surfaces. The body itself is not changed.
# Run inside Blender. In: v3 + v2 (number plate artwork) + lamp textures from lamps.py. Out: a small GLB with only the new parts.
import bpy, bmesh, math, os
from mathutils import Vector
from mathutils.bvhtree import BVHTree
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); TEX = os.path.join(ROOT, 'assets', 'car-white', 'lamps'); OUT = os.path.join(ROOT, 'assets', 'car-white', 'v3-details.glb')
V3, V2 = (os.path.join(ROOT, 'assets', 'car-white', f'nexia-gle-{v}.glb') for v in ('v3', 'v2'))
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=V3)
old = {o.name: o for o in bpy.data.objects if o.type == 'MESH'}; new = []
def world_copy(name, newname):
    o = old[name]; me = o.data.copy(); me.transform(o.matrix_world); c = bpy.data.objects.new(newname, me); bpy.context.scene.collection.objects.link(c); new.append(c); return c
def tree(*names):
    bm = bmesh.new()
    for n in names: me = old[n].data.copy(); me.transform(old[n].matrix_world); bm.from_mesh(me)
    return BVHTree.FromBMesh(bm)
def mat(name, color, rough=0.4, metal=0.0, coat=0.0, image=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = 0.03
    if image: t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(image, check_existing=True); m.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color'])
    return m
garnish = mat('garnish', (0.4, 0.41, 0.41), 0.3, 0.45, 0.6); chrome = mat('d_chrome', (0.66, 0.67, 0.69), 0.09, 1.0); black = mat('d_black', (0.006, 0.006, 0.007), 0.7); slat = mat('d_slat', (0.02, 0.021, 0.023), 0.38); bump = mat('d_bumper', (0.022, 0.024, 0.027), 0.5); foglens = mat('d_fog', (1, 1, 1), 0.12, 0, 1.0, os.path.join(TEX, 'fog.png'))
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(min(1, max(0, (x - a) / (b - a))))
def setmat(o, m): o.data.materials.clear(); o.data.materials.append(m); o.data.polygons.foreach_set('material_index', [0] * len(o.data.polygons)); o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons))
def fine(o, size, keep=lambda c: True):
    """split long edges until the mesh is fine enough to press shapes into"""
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.triangulate(bm, faces=bm.faces)
    for _ in range(7):
        e = [e for e in bm.edges if e.calc_length() > size and (keep((e.verts[0].co + e.verts[1].co) / 2) or keep(e.verts[0].co) or keep(e.verts[1].co))]
        if not e: break
        bmesh.ops.subdivide_edges(bm, edges=e, cuts=1); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    bm.to_mesh(o.data); bm.free()
def drop_normals(o):
    if o.data.has_custom_normals: bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.mesh.customdata_custom_splitnormals_clear(); o.select_set(False)
def flat(curve_obj, name, m, surf, side, y0, z0, lift, bend=True):
    """turns a flat drawing (x right, y up, z towards you) into raised metal lying on the car. side -1: seen from behind, +1: from the front"""
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(curve_obj.evaluated_get(dg)); bpy.data.objects.remove(curve_obj, do_unlink=True)
    for v in me.vertices:
        y, z = y0 + side * v.co.x, z0 + v.co.y; h = surf.ray_cast(Vector((side * 4, y if bend else y0, z)), Vector((-side, 0, 0)), 9)[0]
        if h is None: h = surf.find_nearest(Vector((side * 2.1, y, z)))[0]
        v.co = Vector((h.x + side * (v.co.z + lift), y, z))
    # right-handed for both sides: check one face
    me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); setmat(o, m); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.shade_auto_smooth(angle=math.radians(38)) if False else None; o.select_set(False); me.set_sharp_from_angle(angle=math.radians(40)); new.append(o); return o
def text(s, height, stretch, spacing, depth, bevel, font='bahnschrift.ttf'):
    c = bpy.data.curves.new(s, 'FONT'); c.body = s; f = os.path.join(os.environ.get('WINDIR', 'C:/Windows'), 'Fonts', font)
    if os.path.exists(f): c.font = bpy.data.fonts.load(f, check_existing=True)
    c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.size = height / 0.7; c.space_character = spacing; c.extrude = depth; c.bevel_depth = bevel; c.bevel_resolution = 3; c.resolution_u = 10
    o = bpy.data.objects.new(s, c); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); bpy.data.objects.remove(o, do_unlink=True)
    for v in me.vertices: v.co.x *= stretch
    o = bpy.data.objects.new(s, me); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.update(); return o
def shape(loops, depth, bevel, straight=False):
    c = bpy.data.curves.new('shape', 'CURVE'); c.dimensions = '2D'; c.fill_mode = 'BOTH'; c.extrude = depth; c.bevel_depth = bevel; c.bevel_resolution = 4; c.resolution_u = 10
    for pts in loops:
        if straight: s = c.splines.new('POLY'); s.points.add(len(pts) - 1); [setattr(s.points[i], 'co', (*p, 0, 1)) for i, p in enumerate(pts)]
        else:
            s = c.splines.new('BEZIER'); s.bezier_points.add(len(pts) - 1)
            for i, p in enumerate(pts): b = s.bezier_points[i]; b.co = (*p, 0); b.handle_left_type = b.handle_right_type = 'AUTO'
        s.use_cyclic_u = True
    o = bpy.data.objects.new('shape', c); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.update(); return o
def emblem(w):
    """Daewoo shell: one middle petal between two open wings"""
    half = [(0.30, -0.47), (0.62, -0.32), (0.87, -0.02), (0.99, 0.27), (0.95, 0.46), (0.74, 0.50), (0.52, 0.42), (0.36, 0.30), (0.26, 0.42)]; out = [(0, -0.5)] + half + [(0, 0.47)] + [(-x, y) for x, y in reversed(half)]
    hole = [(0.17, -0.27), (0.40, -0.25), (0.62, -0.08), (0.80, 0.16), (0.85, 0.34), (0.72, 0.35), (0.50, 0.22), (0.30, 0.0)]; k = lambda L: [(x * w, y * w * 0.84) for x, y in L]
    return shape([k(out), k(hole), k([(-x, y) for x, y in hole])], 0.0014, 0.0012)

# ---------------------------------------------------------------- back
panel = tree('boot_panel'); boot = tree('boot_lid', 'boot_panel'); ZC, W, HH = 0.826, 0.335, 0.026
half_h = lambda y: HH * max(0.0, 1 - min(1, abs(y) / W) ** 2.2) + 1e-5
def store_shading(o): # the original shading is cut along with the mesh ...
    me = o.data; a = me.attributes.new('nn', 'FLOAT_VECTOR', 'CORNER'); a.data.foreach_set('vector', [c for n in me.corner_normals for c in n.vector])
def restore_shading(o): # ... and put back exactly
    me = o.data; v = [Vector(d.vector).normalized() for d in me.attributes['nn'].data]; me.attributes.remove(me.attributes['nn']); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.normals_split_custom_set(v)
for name in ('boot_panel', 'boot_lid'): # cut the opening for the recess
    o = world_copy(name, 'd_' + name)
    if name == 'boot_panel': setmat(o, garnish)
    store_shading(o); fine(o, 0.004, lambda c: abs(c.z - ZC) < half_h(c.y) + 0.006 and abs(c.y) < W and c.x < -2.1)
    bm = bmesh.new(); bm.from_mesh(o.data); mid = lambda f: f.calc_center_median()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if mid(f).x < -2.1 and abs(mid(f).y) < W * 0.985 and abs(mid(f).z - ZC) < 1.02 * half_h(mid(f).y)], context='FACES'); bm.to_mesh(o.data); bm.free(); restore_shading(o)
def grid(name, f, nu, nv, m):
    me = bpy.data.meshes.new(name); me.from_pydata([f(i / nu * 2 - 1, j / nv * 2 - 1) for i in range(nu + 1) for j in range(nv + 1)], [], [(i * (nv + 1) + j, i * (nv + 1) + j + 1, (i + 1) * (nv + 1) + j + 1, (i + 1) * (nv + 1) + j) for i in range(nu) for j in range(nv)])
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); setmat(o, m); new.append(o)
    if sum(p.normal.x * p.area for p in me.polygons) > 0: me.flip_normals()
    return o
base = lambda y, z: boot.ray_cast(Vector((-4, y, z)), Vector((1, 0, 0)))[0].x
def recess(q, t):
    q *= 0.9995; t *= 1.16; y = q * W; h = half_h(y); k = math.sqrt(max(0, 1 - q * q)); r = 0.0125 * k * smooth(-1.0, 0.5, t) * (1 - smooth(0.72, 0.99, t))
    lip = 0.0036 * k * math.exp(-((t - 1.03) / 0.09) ** 2) + 0.0016 * k * math.exp(-((t + 1.03) / 0.09) ** 2) + 0.0008 * (1 - smooth(1.06, 1.16, abs(t))); return (base(y, ZC + t * h) + r - lip, y, ZC + t * h)
grid('d_recess', recess, 120, 44, garnish); LX = base(0, ZC)
def disc(name, r, depth, x, y, z, m, bevel=0.0015, seg=48):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, vertices=seg, location=(x, y, z), rotation=(0, math.pi / 2, 0)); o = bpy.context.object; o.name = name; o.data.materials.append(m)
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 3; b.limit_method = 'ANGLE'; bpy.ops.object.modifier_apply(modifier='b')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons)); o.data.set_sharp_from_angle(angle=math.radians(35)); new.append(o); return o
disc('d_lock_ring', 0.0205, 0.016, LX + 0.006, 0, ZC, garnish, 0.004); disc('d_lock', 0.0125, 0.005, LX - 0.003, 0, ZC, chrome, 0.0012); disc('d_lock_core', 0.0085, 0.003, LX - 0.005, 0, ZC, chrome, 0.0008)
bpy.ops.mesh.primitive_cube_add(size=1, location=(LX - 0.0066, 0, ZC)); s = bpy.context.object; s.scale = (0.0006, 0.0022, 0.0115); bpy.ops.object.transform_apply(location=True, scale=True); s.data.materials.append(black); s.name = 'd_keyhole'; new.append(s)
flat(text('NEXIA', 0.036, 1.42, 1.42, 0.0010, 0.0014), 'd_nexia', garnish, panel, -1, 0, 0.748, 0.0004); flat(text('DAEWOO', 0.0105, 1.3, 1.12, 0.0004, 0.0003), 'd_daewoo', chrome, panel, -1, -0.315, 0.695, 0.0004)
flat(emblem(0.047), 'd_badge_rear', chrome, tree('boot_lid'), -1, 0, 0.929, 0.0008)

# ---------------------------------------------------------------- lamps: same lenses, new ray-traced insides
def unroll(names, xc, yc, tex, mats, z0, z1):
    """texture coordinates that follow the lamp round the corner instead of smearing"""
    pts = []; objs = [world_copy(n, 'd_' + n) for n in names]
    for o in objs: pts += [(math.atan2(abs(v.co.y) - yc, abs(v.co.x) - xc), abs(v.co.x), abs(v.co.y)) for v in o.data.vertices]
    n = 48; a0, a1 = min(p[0] for p in pts), max(p[0] for p in pts); bins = [[] for _ in range(n + 1)]
    for a, x, y in pts: bins[round((a - a0) / (a1 - a0) * n)].append((x, y))
    rad = [(a0 + (a1 - a0) * i / n, max(math.hypot(p[0] - xc, p[1] - yc) for p in b)) for i, b in enumerate(bins) if b]; R = [r for _, r in rad] # outer skin only, smoothed
    for _ in range(4): R = [sum(R[max(0, i - 2):i + 3]) / len(R[max(0, i - 2):i + 3]) for i in range(len(R))]
    line = [(a, xc + math.cos(a) * r, yc + math.sin(a) * r) for (a, _), r in zip(rad, R)]; L = [0]
    for i in range(1, len(line)): L.append(L[-1] + math.hypot(line[i][1] - line[i - 1][1], line[i][2] - line[i - 1][2]))
    def s(a):
        for i in range(1, len(line)):
            if a <= line[i][0]: k = (a - line[i - 1][0]) / (line[i][0] - line[i - 1][0]); return L[i - 1] + (L[i] - L[i - 1]) * max(0, k)
        return L[-1]
    for o, m in zip(objs, mats):
        uv = o.data.uv_layers.active or o.data.uv_layers.new(); us = []
        for l in o.data.loops: c = o.data.vertices[l.vertex_index].co; u = s(math.atan2(abs(c.y) - yc, abs(c.x) - xc)) / L[-1]; us.append(u); uv.data[l.index].uv = (u, (c.z - z0) / (z1 - z0))
        print('LAMP', o.name, 'length', round(L[-1], 3), 'u', round(min(us), 3), round(max(us), 3), 'z', round(min(v.co.z for v in o.data.vertices), 3), round(max(v.co.z for v in o.data.vertices), 3)); setmat(o, m)
tail_t, head_t = os.path.join(TEX, 'tail.png'), os.path.join(TEX, 'head.png'); lm = lambda n, t: mat(n, (1, 1, 1), 0.12, 0, 1.0, t)
unroll(['tail_red', 'tail_clear'], 1.9, 0.42, tail_t, [lm('L_tail', tail_t), lm('L_rev', tail_t)], 0.664, 0.922)
unroll(['headlamp', 'indicator'], 1.68, 0.30, head_t, [lm('L_head', head_t), lm('indicator', head_t)], 0.561, 0.697)

# ---------------------------------------------------------------- grille
gr = tree('grille'); front = tree('grille', 'grille_frame'); g = world_copy('grille', 'd_grille_back'); setmat(g, black)
for v in g.data.vertices: v.co.x -= 0.024
f = world_copy('grille_frame', 'd_grille_frame'); setmat(f, chrome)
hit = lambda t, y, z, sx=1: t.ray_cast(Vector((sx * 4, y, z)), Vector((-sx, 0, 0)), 9)[0]
zs = [v.co.z for v in g.data.vertices]; GZ0, GZ1 = min(zs), max(zs)
def tube(name, line, ry, rz, m):
    v, q, k = [], [], 10
    for p in line: v += [(p[0] + math.cos(a * math.tau / k) * ry, p[1], p[2] + math.sin(a * math.tau / k) * rz) for a in range(k)]
    for i in range(len(line) - 1): q += [(i * k + a, i * k + (a + 1) % k, (i + 1) * k + (a + 1) % k, (i + 1) * k + a) for a in range(k)]
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], q); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); setmat(o, m); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); new.append(o)
for i in range(6):
    z = GZ0 + (GZ1 - GZ0) * (i + 0.5) / 6; ys = [y / 200 for y in range(-64, 65) if hit(gr, y / 200, z)]
    if len(ys) > 2: tube(f'd_slat{i}', [(hit(gr, y, z).x - 0.012, y, z) for y in ys], 0.0075, 0.0034, slat)
for s in (1, -1): flat(shape([[(s * 0.079, GZ0 - 0.012), (s * 0.099, GZ0 - 0.012), (s * 0.144, GZ1 - 0.007), (s * 0.120, GZ1 - 0.007)][::s]], 0.006, 0.003, True), 'd_divider', chrome, front, 1, 0, 0, -0.0085)
flat(emblem(0.047), 'd_badge_front', chrome, front, 1, 0, (GZ0 + GZ1) / 2 + 0.002, 0.0015)

# ---------------------------------------------------------------- front bumper: air intake and fog lamp pockets
b = world_copy('bumper_front_face', 'd_bumper_face'); drop_normals(b); near = lambda c: 0.30 < c.z < 0.415 and abs(c.y) < 0.62; fine(b, 0.0055, near)
def box(y, z, cy, cz, hy, hz, r, soft):
    dx, dz = max(0, abs(y - cy) - hy + r), max(0, abs(z - cz) - hz + r); d = math.hypot(dx, dz) - r + min(0, max(abs(y - cy) - hy + r, abs(z - cz) - hz + r)); return 1 - smooth(-soft, 0, d)
IZ = 0.357; intake = lambda y, z: box(y, z, 0, IZ, 0.33, 0.034, 0.02, 0.012); pocket = lambda y, z: box(abs(y), z, 0.485, IZ, 0.1, 0.034, 0.022, 0.016)
deep = [max(intake(v.co.y, v.co.z), 0) for v in b.data.vertices]; bt = tree('bumper_front_face')
for v in b.data.vertices: v.co.x -= 0.038 * intake(v.co.y, v.co.z) + 0.017 * pocket(v.co.y, v.co.z)
setmat(b, old['bumper_front'].data.materials[0]); b.data.materials.append(black)
for p in b.data.polygons:
    if min(deep[i] for i in p.vertices) > 0.93: p.material_index = 1
for i in range(3): z = IZ - 0.0185 + i * 0.0185; tube(f'd_intake{i}', [(hit(bt, y / 100, z).x - 0.014, y / 100, z) for y in range(-32, 33, 2)], 0.009, 0.003, slat)
for s in (1, -1):
    y = s * 0.495; x = hit(bt, y, IZ).x; disc('d_fog_ring', 0.0285, 0.02, x - 0.012, y, IZ, slat, 0.003); disc('d_fog_rim', 0.0245, 0.012, x - 0.0065, y, IZ, chrome, 0.002)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.022, segments=40, ring_count=20, location=(x - 0.001, y, IZ)); o = bpy.context.object; o.scale = (0.28, 1, 1); bpy.ops.object.transform_apply(location=True, scale=True); setmat(o, foglens); uv = o.data.uv_layers.active
    for l in o.data.loops: c = o.data.vertices[l.vertex_index].co; uv.data[l.index].uv = (0.5 + (c.y - y) / 0.046, 0.5 + (c.z - IZ) / 0.046)
    o.name = 'd_fog_lens'; new.append(o)

# ---------------------------------------------------------------- sharp number plates (artwork from the v2 model)
box3 = lambda o: [[f((o.matrix_world @ v.co)[i] for v in o.data.vertices) for i in range(3)] for f in (min, max)]
plates = {(-1 if box3(o)[0][0] < 0 else 1): box3(o) for n, o in old.items() if n.startswith('plate_text')}; before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=V2); added = [o for o in bpy.data.objects if o not in before]
for o in [o for o in added if o.type == 'MESH' and o.name.startswith('plate_text')]:
    lo, hi = box3(o); s = -1 if lo[0] < 0 else 1; L, H = plates[s]; me = o.data.copy(); me.transform(o.matrix_world); d = [(L[i] + H[i] - lo[i] - hi[i]) / 2 for i in range(3)]; d[0] += s * 0.0006
    for v in me.vertices: v.co += Vector(d)
    c = bpy.data.objects.new('d_plate_' + ('front' if s > 0 else 'rear'), me); bpy.context.scene.collection.objects.link(c); new.append(c)

bpy.ops.object.select_all(action='DESELECT')
for o in new: o.select_set(True); print('NEW', o.name, len(o.data.polygons), [m.name for m in o.data.materials])
bpy.ops.export_scene.gltf(filepath=OUT, use_selection=True, export_apply=True, export_yup=True, export_image_format='AUTO'); print('SAVED', OUT)
