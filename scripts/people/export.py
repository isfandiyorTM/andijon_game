import bpy, sys, os, glob
D=os.environ.get('ROCKETBOX_DIR','rocketbox')+'/' # folder with the unpacked Microsoft Rocketbox files
mode='MODE'
files=sorted(glob.glob(D+'rb/files/*.fbx'))
for f in files:
    n=os.path.basename(f).replace('.max.fbx','').replace('.fbx',''); anim=n[0].islower()
    if anim!=(mode=='anim'): continue
    out=D+'people/glb/'+n+'.glb'
    if os.path.exists(out): continue
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.wm.fbx_import(filepath=f)
    a=[o for o in bpy.data.actions]; 
    if anim and a:
        r=a[0].frame_range; bpy.context.scene.frame_start=int(r[0]); bpy.context.scene.frame_end=min(int(r[1]),int(r[0])+360)
    bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',export_image_format='NONE',export_animations=anim,export_skins=True,export_yup=True,export_frame_range=anim,export_force_sampling=True,export_def_bones=False,export_optimize_animation_size=False,export_morph=False,export_lights=False,export_cameras=False,export_all_influences=False)
    print('EXPORTED',n,flush=True)
