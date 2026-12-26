# Models the inside of the Nexia lamps (reflectors, bulbs, ribbed glass) unrolled flat, and ray-traces them into lens textures.
# x = distance round the lamp from its inner edge, z = height, camera looks along +y
import bpy, math, sys, os
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), 'assets', 'car-white', 'lamps'); os.makedirs(OUT, exist_ok=True); SAMPLES = int(os.environ.get('LAMP_SAMPLES', '160'))
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene
S.render.engine = 'CYCLES'; S.cycles.samples = SAMPLES; S.cycles.use_denoising = True; S.cycles.max_bounces = 14; S.cycles.transmission_bounces = 12; S.cycles.glossy_bounces = 8; S.cycles.sample_clamp_indirect = 6
try:
    p = bpy.context.preferences; p.addons['cycles'].preferences.compute_device_type = 'OPTIX'; p.addons['cycles'].preferences.get_devices()
    for d in p.addons['cycles'].preferences.devices: d.use = d.type == 'OPTIX'
    S.cycles.device = 'GPU'
except Exception as e: print('CPU render', e)
S.view_settings.view_transform = 'Standard'
def mat(name, color, rough=0.3, metal=0.0, trans=0.0, ior=1.5, emit=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Transmission Weight'].default_value = trans; b.inputs['IOR'].default_value = ior
    if emit: b.inputs['Emission Color'].default_value = (*color, 1); b.inputs['Emission Strength'].default_value = emit
    return m
def grid(name, f, nu, nv, m, smooth=True):
    v = [f(i / nu, j / nv) for i in range(nu + 1) for j in range(nv + 1)]; q = [(i * (nv + 1) + j, (i + 1) * (nv + 1) + j, (i + 1) * (nv + 1) + j + 1, i * (nv + 1) + j + 1) for i in range(nu) for j in range(nv)]
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], q); o = bpy.data.objects.new(name, me); S.collection.objects.link(o); me.materials.append(m)
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    return o
def box(x0, x1, y0, y1, z0, z1, m):
    bpy.ops.mesh.primitive_cube_add(size=1, location=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)); o = bpy.context.object; o.scale = (x1 - x0, y1 - y0, z1 - z0); o.data.materials.append(m); return o
def bowl(x0, x1, z0, z1, depth, m, power=2.2, flat=0.0, facets=0):
    """mirror-like reflector pressed into a rectangular chamber"""
    def f(u, v):
        a, b = 2 * u - 1, 2 * v - 1; r = min(1.0, (abs(a) ** power + abs(b) ** power) ** (1 / power)); d = depth * (1 - r * r) * (1 - flat) + depth * flat * (1 - max(abs(a), abs(b)) ** 10)
        if facets: d += 0.0016 * math.sin(a * facets * math.pi) * (1 - abs(a) ** 6)
        return (x0 + (x1 - x0) * u, 0.012 + d, z0 + (z1 - z0) * v)
    return grid('bowl', f, 140, 90, m)
def lens(x0, x1, z0, z1, m, ribs, amp, zribs=0, zamp=0.0, thick=0.0035):
    """glass: smooth outside, moulded ribs inside"""
    nu, nv = (int(ribs * 14) if ribs else 40), (int(zribs * 12) if zribs else 24)
    def back(u, v): return (x0 + (x1 - x0) * u, thick + amp * abs(math.sin(u * ribs * math.pi)) + zamp * abs(math.sin(v * zribs * math.pi)), z0 + (z1 - z0) * v)
    a = grid('lens_in', back, nu, nv, m); b = grid('lens_out', lambda u, v: (x0 + (x1 - x0) * u, 0.0, z0 + (z1 - z0) * v), 2, 2, m); b.data.flip_normals()
    bpy.ops.object.select_all(action='DESELECT'); a.select_set(True); b.select_set(True); bpy.context.view_layer.objects.active = a; bpy.ops.object.join(); return a
def bulb(x, z, r, y, glass, cap):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(x, y, z), segments=40, ring_count=24); o = bpy.context.object; o.data.materials.append(glass); bpy.ops.object.shade_smooth()
    bpy.ops.mesh.primitive_cylinder_add(radius=r * 0.62, depth=r * 2, location=(x, y + r * 1.5, z), rotation=(math.pi / 2, 0, 0)); bpy.context.object.data.materials.append(cap)
def light(loc, rot, size, power, size_y=None):
    d = bpy.data.lights.new('a', 'AREA'); d.energy = power; d.size = size
    if size_y: d.shape = 'RECTANGLE'; d.size_y = size_y
    o = bpy.data.objects.new('a', d); o.location = loc; o.rotation_euler = rot; S.collection.objects.link(o)
def world(v):
    w = bpy.data.worlds.new('w'); w.use_nodes = True; S.world = w; next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND').inputs[0].default_value = (v, v, v * 1.03, 1)
def shoot(w, h, px, name):
    c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.ortho_scale = max(w, h); o = bpy.data.objects.new('c', c); o.location = (w / 2, -1, h / 2); o.rotation_euler = (math.pi / 2, 0, 0); S.collection.objects.link(o); S.camera = o
    S.render.resolution_x = px; S.render.resolution_y = round(px * h / w); S.render.filepath = os.path.join(OUT, name + '.png'); S.render.image_settings.file_format = 'PNG'; bpy.ops.render.render(write_still=True)
    for ob in list(bpy.data.objects): bpy.data.objects.remove(ob, do_unlink=True)
chrome = mat('chrome', (0.93, 0.94, 0.95), 0.06, 1); satin = mat('satin', (0.62, 0.62, 0.63), 0.22, 1); dark = mat('dark', (0.02, 0.02, 0.022), 0.5); grey = mat('grey', (0.35, 0.35, 0.36), 0.45)
clear = mat('clear', (1, 1, 1), 0.0, 0, 1, 1.49); red = mat('red', (0.62, 0.006, 0.012), 0.02, 0, 1, 1.49); amber = mat('amber', (0.78, 0.25, 0.03), 0.02, 0, 1, 1.49)
bulbclear = mat('bulbclear', (0.95, 0.95, 0.95), 0.05, 0, 0.7); bulbamber = mat('bulbamber', (0.95, 0.38, 0.04), 0.1, 0, 0.35); bulbred = mat('bulbwarm', (0.95, 0.85, 0.7), 0.1, 0, 0.4)

def tail(W, z0, zs, z1):
    H = z1 - z0; k = zs - z0; world(0.55)
    # red part: tail and brake chambers over a row of reflex prisms
    n = 3; e = W / n
    for i in range(n): bowl(e * i + 0.003, e * (i + 1) - 0.003, 0.05, k - 0.003, 0.05, satin, 2.6, 0.25); bulb(e * (i + 0.5), 0.05 + (k - 0.05) * 0.5, 0.0115, 0.034, bulbred, grey)
    for i in range(1, n): box(e * i - 0.002, e * i + 0.002, 0.008, 0.03, 0.05, k, grey)
    grid('reflex', lambda u, v: (W * u, 0.007 + 0.004 * abs(math.sin(u * W / 0.0052 * math.pi)) + 0.004 * abs(math.sin(v * 9 * math.pi)), 0.004 + 0.044 * v), int(W / 0.0052 * 8), 72, chrome, False)
    lens(0, W, 0, k, red, W / 0.0085, 0.0011, k / 0.03, 0.0005); box(0, W, 0.005, 0.02, k - 0.002, k + 0.002, dark); box(0, W, 0.0045, 0.012, 0.047, 0.05, mat('dr', (0.05, 0, 0), 0.4))
    # clear part: reversing lamp inside, indicator outside
    m = W * 0.5
    bowl(0.0, m - 0.002, k + 0.003, H, 0.045, chrome, 2.4, 0.2, 5); bulb(m * 0.62, k + (H - k) * 0.48, 0.0115, 0.03, bulbclear, grey); bowl(m + 0.002, W, k + 0.003, H, 0.045, chrome, 2.4, 0.2, 5); bulb(m + (W - m) * 0.42, k + (H - k) * 0.48, 0.0125, 0.03, bulbamber, grey)
    box(m - 0.0025, m + 0.0025, 0.006, 0.05, k, H, grey); lens(0, W, k, H, clear, W / 0.0075, 0.0013, 0, 0)
    light((W * 0.5, -0.7, H + 0.75), (math.radians(42), 0, 0), 0.9, 16, 0.35); light((-0.6, -0.8, H * 0.6), (math.radians(88), 0, math.radians(-38)), 0.4, 5); light((W + 0.6, -0.8, H * 0.5), (math.radians(88), 0, math.radians(38)), 0.4, 5)
    shoot(W, H, 2048, 'tail')

def head(W, Wi, H):
    """Wi: where the indicator starts"""
    world(0.13); a = Wi * 0.27
    bowl(0.0, a - 0.002, 0, H, 0.03, satin, 3.5, 0.5, 3); bulb(a * 0.55, H * 0.5, 0.0065, 0.024, bulbclear, grey); box(a - 0.002, a + 0.001, 0.006, 0.03, 0, H, grey) # side light
    bowl(a + 0.002, Wi - 0.003, 0.002, H - 0.002, 0.085, chrome, 2.0, 0.12); cx, cz = (a + Wi) / 2, H * 0.5
    bulb(cx, cz, 0.0095, 0.05, bulbclear, satin); bpy.ops.mesh.primitive_cylinder_add(radius=0.0115, depth=0.016, location=(cx, 0.036, cz), rotation=(math.pi / 2, 0, 0)); bpy.context.object.data.materials.append(satin); bpy.ops.object.modifier_add(type='BEVEL'); bpy.context.object.modifiers[0].width = 0.003; bpy.context.object.modifiers[0].segments = 4
    lens(0, a, 0, H, clear, a / 0.0062, 0.0010); lens(a, Wi, 0, H, clear, (Wi - a) / 0.0105, 0.0012, 3, 0.0012)
    box(Wi - 0.003, Wi + 0.003, -0.001, 0.05, 0, H, dark)
    bowl(Wi + 0.003, W, 0, H, 0.05, chrome, 2.4, 0.25, 4); bulb(Wi + (W - Wi) * 0.42, H * 0.5, 0.0115, 0.034, bulbclear, grey); lens(Wi + 0.002, W, 0, H, amber, (W - Wi) / 0.006, 0.0011, H / 0.03, 0.0005)
    light((W * 0.45, -0.7, H + 0.7), (math.radians(44), 0, 0), 0.8, 9, 0.16); light((-0.55, -0.7, H * 0.5), (math.radians(88), 0, math.radians(-40)), 0.3, 4); light((W + 0.5, -0.7, H * 0.3), (math.radians(92), 0, math.radians(40)), 0.3, 4)
    shoot(W, H, 2048, 'head')

def fog():
    world(0.12); H = 0.05; bowl(-0.004, H + 0.004, -0.004, H + 0.004, 0.03, chrome, 2.0); bulb(H / 2, H / 2, 0.0055, 0.022, bulbclear, satin); lens(0, H, 0, H, clear, 11, 0.0012); light((H / 2, -0.5, H + 0.5), (math.radians(44), 0, 0), 0.4, 3.2, 0.15); shoot(H, H, 512, 'fog')
which = os.environ.get('LAMP_ONLY', 'tail,head,fog').split(',')
if 'tail' in which: tail(0.46, 0.664, 0.826, 0.922)
if 'head' in which: head(0.50, 0.352, 0.136)
if 'fog' in which: fog()
print('lamps done')
