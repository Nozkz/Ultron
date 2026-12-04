# ULTRON head v2: stronger anatomy; eyes, panels and seams are drawn in the shader from TEXCOORD_0 = the original
# sphere direction (x, z), so their edges stay crisp at any resolution.
import math, sys
import numpy as np
import trimesh
U, V = 256, 176
th = np.linspace(0, math.pi, V + 1); ph = np.linspace(0, 2 * math.pi, U + 1)
T, P = np.meshgrid(th, ph, indexing='ij')
x = np.sin(T) * np.sin(P); y = -np.sin(T) * np.cos(P); z = np.cos(T)          # -y = face
g = lambda d2, s: np.exp(-d2 / (2 * s * s))
ss = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((v - a) / (b - a), 0, 1))
f = np.clip(-y, 0, 1); ax = np.abs(x)
sx = 0.65 + 0.04 * ss(0.2, 0.8, z)                                              # fuller cranium
sy = np.where(y < 0, 0.86 * (1 - 0.14 * f), 0.86 * 1.08)                        # flat face, full back
t = np.clip((-0.1 - z) / 0.9, 0, 1)
sx = sx * (1 - 0.42 * t ** 1.6)                                                 # strong jaw taper
sy = np.where(y < 0, sy * (1 - 0.22 * t * f), sy * (1 - 0.18 * t))
sz = 1.10
X, Y, Z = x * sx, y * sy, z * sz
r = np.zeros_like(x)
r += 0.075 * g((z - 0.29) ** 2 * 1.0 + (ax - 0.24) ** 2 * 0.35, 0.055)          # brow ridge
r -= 0.12 * g((ax - 0.29) ** 2 + ((z - 0.12) * 1.5) ** 2, 0.075)                # eye sockets
nose = ss(0.26, -0.16, z) * np.where(z > -0.24, 1.0, np.exp(-((z + 0.24) / 0.05) ** 2))
r += 0.15 * nose * g(x * x, 0.042)                                              # nose bridge and tip
r += 0.05 * g((ax - 0.08) ** 2 + (z + 0.28) ** 2 * 3, 0.035)                    # nostril wings
r += 0.06 * g((ax - 0.47) ** 2 + (z + 0.04) ** 2 * 1.4, 0.085)                  # cheekbones
r -= 0.05 * g((ax - 0.40) ** 2 * 0.8 + (z + 0.33) ** 2, 0.085)                  # cheek hollows
r -= 0.035 * g((ax - 0.66) ** 2 + (z - 0.27) ** 2, 0.08)                        # temples
r += 0.035 * g(x * x * 0.7 + (z + 0.46) ** 2 * 5, 0.06)                         # lips
r -= 0.03 * g(x * x * 0.35 + (z + 0.475) ** 2 * 60, 0.05)                       # mouth slit
r += 0.075 * g(x * x * 0.7 + (z + 0.80) ** 2 * 1.6, 0.09)                       # chin
r = r * f ** 0.6
L = np.sqrt(X * X + Y * Y + Z * Z) + 1e-9
X, Y, Z = X + X / L * r, Y + Y / L * r, Z + Z / L * r
Z = np.where(Z < -0.99, -0.99 + (Z + 0.99) * 0.15, Z)
verts = np.stack([X, Z, -Y], -1).reshape(-1, 3)                                 # glTF: y up, face +z
uv = np.stack([x, z], -1).reshape(-1, 2)
W = U + 1
faces = []
for i in range(V):
    for j in range(U):
        a, b, c, d = i * W + j, i * W + j + 1, (i + 1) * W + j + 1, (i + 1) * W + j
        faces += [[a, d, c], [a, c, b]]
head = trimesh.Trimesh(vertices=verts, faces=np.array(faces), process=False)
head.visual = trimesh.visual.TextureVisuals(uv=uv)
neck = trimesh.creation.cylinder(radius=0.25, height=0.9, sections=72); neck.apply_translation([0, -1.36, -0.10])
scene = trimesh.Scene(); scene.add_geometry(head, node_name='Head', geom_name='Head'); scene.add_geometry(neck, node_name='Neck', geom_name='Neck')
scene.export(sys.argv[1]); print('faces', len(faces))
