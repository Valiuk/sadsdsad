"""Готує дані для Unity-версії: моделі та рельєф у .bytes, маски землі, небо, хвилі.
python3 tools/unity_assets.py <густі моделі .js> <level.json> <папка з *_h.npy> <Assets>
Усі координати тут уже дзеркальні по X (three.js правосторонній, Unity лівосторонній)."""
import base64, json, os, struct, sys
import numpy as np
from PIL import Image

HI, LEVEL, TEX, OUT = sys.argv[1:5]
SCALE = [.31, .29, .22, .36, .42, .5, .8, .9, 1.1, .9, 1.1, 1.2, 1]
src = open(HI).read(); M = json.loads(src[src.index('=') + 1:].rstrip(';\n')); L = json.load(open(LEVEL))
DATA = os.path.join(OUT, 'Data'); TX = os.path.join(OUT, 'Textures'); os.makedirs(DATA, exist_ok=True)
rng = np.random.default_rng(7)
def text(s): b = s.encode(); return struct.pack('<i', len(b)) + b

def write(name, pos, nrm, uv, subs, skin=None, bones=None):
    """subs: [(матеріал, (r,g,b), індекси)]"""
    f = bytearray(struct.pack('<iii', len(pos), len(subs), len(bones or [])))
    for a in (pos, nrm, uv): f += np.asarray(a, '<f4').tobytes()
    if bones: f += skin[0].astype('u1').tobytes() + skin[1].astype('u1').tobytes()
    for m, c, i in subs: f += struct.pack('<iBBBi', m, *c, len(i)) + np.asarray(i, '<i4').tobytes()
    for k, p, at in bones or []: f += text(k) + text(p or '') + struct.pack('<3f', *at)   # кістки лишаються у просторі three.js
    open(os.path.join(DATA, name + '.bytes'), 'wb').write(f)
    print(f'{name}: {len(pos)} вершин, {sum(len(s[2]) for s in subs) // 3} трикутників, {len(subs)} матеріалів')

def model(name):
    m = M[name]; get = lambda k, t: np.frombuffer(base64.b64decode(m[k]), t)
    lo, hi = np.array(m['lo']), np.array(m['hi']); nv = m['nv']
    v = lo + get('v', '<u2').reshape(-1, 3) / 65535. * (hi - lo); n = get('n', 'i1').reshape(-1, 3) / 127.; n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
    raw = base64.b64decode(m['t']); t = np.frombuffer(raw, '<u2' if len(raw) == m['nt'] * 6 else '<u4').reshape(-1, 3).astype(int)
    c, mt = get('c', 'u1').reshape(-1, 4)[:, :3], get('m', 'u1'); assert len(v) == nv and len(t) == m['nt']
    BI = BW = None
    if m.get('bones'):
        # Рука, що в спокої торкається стегна чи пояса, злита з ними сіткою: розриваємо, інакше тіло тягнеться за рукою
        BI = get('bi', 'u1').reshape(nv, -1); BW = get('bw', 'u1').reshape(nv, -1).astype(float); assert BI.shape[1] == 4
        N_ = [b[0] for b in m['bones']]; part = np.array([dict(up=1, lo=2, wp=3).get(b[:2], 0) for b in N_]); side = np.array([b[-1] == 'R' for b in N_]); far = lambda a, b: (np.abs(part[a] - part[b]) > 1) & ~((part[a] == 3) | (part[b] == 3)) | (part[a] == 3) ^ (part[b] == 3) | (part[a] > 0) & (part[b] > 0) & (part[a] < 3) & (part[b] < 3) & (side[a] != side[b])
        top = BI[np.arange(nv), BW.argmax(1)]; BW[far(BI, top[:, None])] = 0; BW = BW / BW.sum(1, keepdims=True)
        BW = np.round(BW * 255).astype(int); BW[np.arange(nv), BW.argmax(1)] += 255 - BW.sum(1); q = top[t]; bad = far(q[:, 0], q[:, 1]) | far(q[:, 1], q[:, 2]) | far(q[:, 0], q[:, 2]); t = t[~bad]; print('розірвано', bad.sum())
        lab = np.arange(nv)                                   # уривки, що лишилися висіти в повітрі, прибираємо
        while True:
            lo_ = lab[t].min(1); new = lab.copy(); [np.minimum.at(new, t[:, i], lo_) for i in range(3)]; new = new[new]
            if (new == lab).all(): break
            lab = new
        t = t[np.bincount(lab[t[:, 0]], minlength=nv)[lab[t[:, 0]]] >= 60]
    # Матеріал і відтінок трикутника: за більшістю вершин
    key = mt.astype(int) << 24 | c[:, 0].astype(int) << 16 | c[:, 1].astype(int) << 8 | c[:, 2]
    k = key[t]; tk = np.where(k[:, 1] == k[:, 2], k[:, 1], k[:, 0])
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); ax = np.abs(fn).argmax(1)
    # Розгортка: проєкція на грань за найбільшою віссю нормалі
    corner = np.stack([t.ravel(), np.repeat(ax, 3), np.repeat(tk, 3)], 1); u, inv = np.unique(corner, axis=0, return_inverse=True); inv = inv.reshape(-1, 3)
    p, q = v[u[:, 0]], n[u[:, 0]]; mir = np.array([-1, 1, 1]); P = p * mir; s = np.array(SCALE)[u[:, 2] >> 24][:, None]
    uv = np.where(u[:, 1:2] == 0, P[:, [2, 1]], np.where(u[:, 1:2] == 1, P[:, [0, 2]], P[:, [0, 1]])) * s
    subs = [(int(x) >> 24, (int(x) >> 16 & 255, int(x) >> 8 & 255, int(x) & 255), inv[tk == x][:, [0, 2, 1]].ravel()) for x in np.unique(tk)]
    skin = None
    if BI is not None: skin = (BI[u[:, 0]], BW[u[:, 0]])
    write(name, P, q * mir, uv, subs, skin, m.get('bones'))

ONLY = sys.argv[5:]
for name in ONLY or [*L['inst'], 'hero']: model(name)
if ONLY: sys.exit()

# ---------- Рельєф ----------
SIZE, G, CELL = L['size'], L['grid'], L['cell']; N = G + 1; H = np.array(L['H']).reshape(N, N)      # H[z][x], простір three.js
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
gz, gx = np.gradient(H, CELL); ny = 1 / np.sqrt(1 + gx ** 2 + gz ** 2)
xs = np.arange(N) * CELL - SIZE / 2; X, Z = np.meshgrid(xs, xs)
pos = np.stack([-X, H, Z], -1).reshape(-1, 3); nrm = np.stack([gx * ny, ny, -gz * ny], -1).reshape(-1, 3)
uv = np.stack([1 - (X + SIZE / 2) / SIZE, (Z + SIZE / 2) / SIZE], -1).reshape(-1, 2)
rock = smooth(.86, .7, ny); tri = np.array(L['idx']).reshape(-1, 3)
steep = (rock.ravel()[tri] > .01).any(1); order = [0, 2, 1]
used = np.unique(tri); remap = np.full(N * N, -1); remap[used] = np.arange(len(used)); tri = remap[tri]
write('ground', pos[used], nrm[used], uv[used], [(100, (0, 0, 0), tri[~steep][:, order].ravel()), (101, (0, 0, 0), tri[steep][:, order].ravel())])

# ---------- Маски землі: де бруківка, трава чи скеля, калюжі ----------
R = 2048; px = (np.arange(R) + .5) / R; U, V = np.meshgrid(px, px)          # рядок 0 = найменше z, стовпець 0 = найменше x (Unity)
wx, wz = SIZE / 2 - U * SIZE, V * SIZE - SIZE / 2                            # координати three.js
def bil(a, fx, fy, wrap=False):
    h, w = a.shape; x0, y0 = np.floor(fx).astype(int), np.floor(fy).astype(int); tx, ty = fx - x0, fy - y0
    f = (lambda i, n: i % n) if wrap else (lambda i, n: np.clip(i, 0, n - 1)); a = a.astype('f4')
    return (a[f(y0, h), f(x0, w)] * (1 - tx) + a[f(y0, h), f(x0 + 1, w)] * tx) * (1 - ty) + (a[f(y0 + 1, h), f(x0, w)] * (1 - tx) + a[f(y0 + 1, h), f(x0 + 1, w)] * tx) * ty
cov = np.array(L['cover'], 'u1').reshape(512, 512, 4) / 255.
cx, cz = (wx + SIZE / 2) / SIZE * 512 - .5, (wz + SIZE / 2) / SIZE * 512 - .5; cr, cg, cb = (bil(cov[..., i], cx, cz) for i in range(3))
def hgt(k, s): h = np.load(os.path.join(TEX, k + '_h.npy')); h = (h - h.min()) / np.ptp(h); n = len(h); return bil(h, -wx * s * n, wz * s * n, True)   # у Unity планарна розгортка йде від дзеркального X
hm, hf, hg = hgt('mud', .36), hgt('flag', .31), hgt('grass', .42)
grid = lambda a: bil(a, (wx + SIZE / 2) / CELL, (wz + SIZE / 2) / CELL)
flat = grid(ny); near = rock.copy()
for _ in range(2): near = np.maximum.reduce([np.roll(near, d, (0, 1)) for d in [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)]])
stone = smooth(-.1, .1, cr * 1.6 - .75 + (hf - hm) * .55); grass = smooth(-.12, .12, cb * 1.5 - .55 + (hg - hm) * .5) * (1 - np.clip(grid((near > .01) * 1.), 0, 1))
pud = smooth(.02, .1, cg - .42 - (hm * (1 - stone) + hf * stone) * .36) * smooth(.95, .985, flat); cliff = np.clip(grid(rock) + (hm - .5) * .3 * (grid(rock) > .02), 0, 1)
def png(name, a): Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1')[::-1]).save(os.path.join(TX, name), optimize=True)
one = np.ones_like(stone); png('ground_flat_k.png', np.stack([stone, grass, pud, one], -1)); png('ground_steep_k.png', np.stack([stone * (1 - cliff), cliff, pud * (1 - cliff), one], -1))
print('бруківка %.2f трава %.2f калюжі %.3f скеля %.2f' % tuple(a[bil(H, (wx + SIZE / 2) / CELL, (wz + SIZE / 2) / CELL) > .5].mean() for a in (stone, grass, pud, cliff)))

# ---------- Хвилі: нормалі, що повторюються ----------
n = 512; Y, Xg = np.mgrid[0:n, 0:n] / n * 2 * np.pi; h = 0
for _ in range(70): kx, kz = rng.integers(-14, 15, 2); a = np.hypot(kx, kz) or 1; h = h + np.sin(kx * Xg + kz * Y + rng.random() * 6.28) * rng.random() / a ** 1.1
dy, dx = np.gradient(h); k = .32 / np.std(np.hypot(dx, dy)) * .5; w = np.stack([-dx * k, -dy * k, np.ones_like(h)], -1); w /= np.linalg.norm(w, axis=-1, keepdims=True); png('waves_n.png', w * .5 + .5)

# ---------- Нічне небо з хмарами (широта-довгота) ----------
W, Hh = 2048, 1024; lon, lat = np.meshgrid((np.arange(W) + .5) / W * 2 * np.pi, ((np.arange(Hh) + .5) / Hh - .5) * np.pi); d = np.stack([np.cos(lat) * np.sin(lon), np.sin(lat), np.cos(lat) * np.cos(lon)], -1)
def noise(p, g=rng.random((64, 64, 64)).astype('f4')):
    i = np.floor(p).astype(int); f = (p - i).astype('f4'); f = f * f * (3 - 2 * f); r = 0
    for c in np.ndindex(2, 2, 2): r = r + g[tuple((i[..., a] + c[a]) % 64 for a in range(3))] * np.prod([f[..., a] if c[a] else 1 - f[..., a] for a in range(3)], axis=0)
    return r
up = np.maximum(d[..., 1], .04); q = np.stack([d[..., 0] / (up + .25), np.zeros_like(up) + 3, d[..., 2] / (up + .25)], -1) * 2.1
q = q + noise(q * 1.3)[..., None] * .8; c = sum(noise(q * 2 ** o + o * 9) * .5 ** (o + 1) for o in range(6)); cl = smooth(.42, .72, c)
base = np.array([.012, .019, .032]) + np.array([.02, .027, .036]) * (1 - np.clip(d[..., 1:2], 0, 1)) ** 4
stars = (rng.random((Hh, W)) > .9994) * rng.random((Hh, W)) * np.cos(lat) * (1 - cl) * (d[..., 1] > .1) * .5
sky = base * (1 - .5 * cl[..., None]) + np.array([.05, .064, .085]) * (cl * (.35 + .65 * smooth(.75, .45, c)))[..., None] + stars[..., None]; sky[: Hh // 2] = base[Hh // 2] * .8
srgb = np.where(sky < .0031308, sky * 12.92, 1.055 * np.maximum(sky, 1e-5) ** (1 / 2.4) - .055); png('sky.png', srgb + (rng.random((Hh, W, 1)) - .5) / 255)

# ---------- Світіння, полум'я, крапля ----------
g = np.mgrid[0:256, 0:256] / 127.5 - 1; r = np.hypot(*g)
def rgba(name, rgb, a): a = np.clip(a, 0, 1) * (r < .98); png(name, np.dstack([np.broadcast_to(np.array(rgb, float), (256, 256, 3)) if np.ndim(rgb) == 1 else rgb, a]))
rgba('glow_g.png', [1, 1, 1], np.clip(1 - r, 0, 1) ** 2.6)
fl = np.clip(1 - np.hypot(g[1] * 1.5, g[0] * .95 + .1), 0, 1); rgba('flame_g.png', np.dstack([np.ones_like(fl), .22 + .55 * fl, .03 + .3 * fl ** 2]), smooth(0, .55, fl) ** 1.5)
rgba('drop_g.png', [1, 1, 1], np.exp(-(g[1] * 5) ** 2) * smooth(1, .5, np.abs(g[0])))
mr = r / .62; mott = noise(np.dstack([g[0] * 4 + 9, g[1] * 4 + 9, 0 * r + 2])) * .6 + noise(np.dstack([g[0] * 9 + 9, g[1] * 9 + 9, 0 * r + 5])) * .4
disc = smooth(1.02, .98, mr); lum = disc * (.45 + .75 * mott) * np.sqrt(np.clip(1.1 - mr ** 2, 0, 1)) + (1 - disc) * .05 * np.clip(1 - (r - .62) / .36, 0, 1) ** 2; rgba('moon_g.png', np.dstack([lum, lum * .98, lum * .9]), np.where(disc > 0, np.maximum(disc, 0), 1))

# ---------- Кущі трави ----------
tufts = []; fy = lambda x, z: float(bil(H, np.array((x + SIZE / 2) / CELL), np.array((z + SIZE / 2) / CELL)))
while len(tufts) < 9000:
    x, z = (rng.random(2) - .5) * 205; y = fy(x, z); j, i = int((z + SIZE / 2) / SIZE * 512), int((x + SIZE / 2) / SIZE * 512)
    if y < .6 or cov[j, i, 2] * 255 < 70 + rng.random() * 120 or cov[j, i, 1] > .59 or abs(fy(x + 1, z) - y) > .75: continue
    tufts.append((-x, y - .03, z, .5 + rng.random() * .62))

# ---------- Острів ----------
f = bytearray(struct.pack('<if', G, SIZE)) + np.asarray(H, '<f4').tobytes()        # висоти й перешкоди лишаються у просторі three.js: у ньому рахується рух
f += struct.pack('<i', len(L['col']))
for c in L['col']: f += struct.pack('<4fi', c['x'], c['z'], c['r'], c['top'], bool(c.get('soft')))
f += struct.pack('<3f', *L['spawn'])
for k in ('fires', 'beacons'): f += struct.pack('<i', len(L[k])) + np.asarray(L[k], '<f4').tobytes()
f += struct.pack('<i', len(L['inst']))
for k, l in L['inst'].items():
    f += text(k) + struct.pack('<i', len(l))
    for x, y, z, qx, qy, qz, qw, s in l: f += struct.pack('<8f', -x, y, z, qx, -qy, -qz, qw, s)
f += struct.pack('<i', len(tufts)) + np.asarray(tufts, '<f4').tobytes()
open(os.path.join(DATA, 'island.bytes'), 'wb').write(f); print('острів', len(f))
