"""
Extracts the logo-blossom assets from the supplied official logo. Nothing is redrawn.

  python -m pip install numpy pillow scipy scikit-image
  python client/scripts/logo-blossom/extract.py

Reads   ayrish-jewels-logo-original.png (the supplied file, untouched)
Writes  src/assets/logo-blossom/ayrish-jewels-logo.webp   lossless transparent cutout
        src/components/LogoBlossom/lotusGeometry.js       measured petal edges

Cutout: the artwork is opaque on white. Each edge pixel is un-mixed from white using the ink
colour of the nearest solid pixel, so the cutout composited on white reproduces the original.

Geometry: the 50% coverage contour of the lotus (sub-pixel) is split at its corners into the two
strokes of every petal. Each stroke is stored as paired outer/inner edge stations, root to tip.
The parts of a petal the logo hides (behind a neighbour, or open at the root) get a short
continuation to the root, flagged so the renderer can retract it before the logo settles.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage
from skimage import measure

HERE = Path(__file__).resolve().parent
CLIENT = HERE.parents[1]
STATIONS = 44
PAD = 2

rgb = np.array(Image.open(HERE / 'ayrish-jewels-logo-original.png').convert('RGB')).astype(float)
depth = 255 - rgb.min(axis=2)

# ---- Cutout -------------------------------------------------------------------------------
solid = ndimage.binary_erosion(depth > 150, iterations=2)
# Thin strokes (the decorative lines, serifs) have no eroded core: use their darkest ridge.
ridge = (depth > 120) & (depth >= ndimage.maximum_filter(depth, 3) - 6)
core = solid | (ridge & ~ndimage.binary_dilation(solid, iterations=5))
nearest = ndimage.distance_transform_edt(~core, return_distances=False, return_indices=True)
ink = rgb[nearest[0], nearest[1]]
near = ndimage.distance_transform_edt(~(depth > 60)) <= 2.5  # drops stray background specks
span = 255 - ink
alpha = np.clip(((255 - rgb) * span).sum(2) / np.maximum((span**2).sum(2), 1), 0, 1)
alpha[solid] = 1
alpha[~near] = 0
alpha = np.where(alpha > 0.985, 1, alpha)
a8 = np.round(alpha * 255)
a = a8[..., None] / 255
colour = np.where(a > 0, (rgb - 255 * (1 - a)) / np.maximum(a, 1e-6), ink)
rgba = np.dstack([np.clip(np.round(colour), 0, 255), a8]).astype(np.uint8)

ys, xs = np.where(a8 > 0)
X0, Y0 = xs.min() - PAD, ys.min() - PAD
X1, Y1 = xs.max() + 1 + PAD, ys.max() + 1 + PAD
# Symmetric about the lotus axis, so centring the box centres the mark optically.
AXIS = 886.5
half = int(np.ceil(max(AXIS - X0, X1 - AXIS)))
X0, X1 = int(AXIS - half + 0.5), int(AXIS + half + 0.5)
logo = rgba[Y0:Y1, X0:X1]
out = CLIENT / 'src/assets/logo-blossom/ayrish-jewels-logo.webp'
Image.fromarray(logo).save(out, lossless=True, quality=100, method=6)

back = np.array(Image.open(out).convert('RGBA')).astype(float)
ba = back[..., 3:] / 255
error = np.abs(back[..., :3] * ba + 255 * (1 - ba) - rgb[Y0:Y1, X0:X1]).max(2)
print(f'cutout {logo.shape[1]}x{logo.shape[0]} at ({X0},{Y0}), {out.stat().st_size} bytes')
print(f'vs original on white: mean {error.mean():.3f}, p99.9 {np.percentile(error, 99.9):.1f}, max {error.max():.0f} (of 255)')

# ---- Geometry -----------------------------------------------------------------------------
lotus = alpha[90:480, 640:1135]
# find_contours counts from pixel centres; the renderer from pixel edges, hence the half pixel.
contours = [c[:, ::-1] + [640.5, 90.5] for c in measure.find_contours(lotus, 0.5)]
contours.sort(key=len, reverse=True)
outline, heart, flame = contours[:3]


def nearest_index(curve, point):
    return int(np.argmin(((curve - point) ** 2).sum(1)))


def between(curve, start, end, sign=0):
    """The arc of a closed contour between two corners: the shorter, or the one on a given side."""
    ring = curve[:-1]
    i, j = nearest_index(ring, start), nearest_index(ring, end)
    n = len(ring)
    ahead = ring[[(i + k) % n for k in range((j - i) % n + 1)]]
    behind = ring[[(i - k) % n for k in range((i - j) % n + 1)]]
    if sign:
        return ahead if (ahead[:, 0].mean() < behind[:, 0].mean()) == (sign > 0) else behind
    length = lambda c: np.hypot(*np.diff(c, axis=0).T).sum()
    return ahead if length(ahead) < length(behind) else behind


def bezier(p0, p1, p2, n=24):
    t = np.linspace(0, 1, n)[:, None]
    return (1 - t) ** 2 * np.array(p0) + 2 * t * (1 - t) * np.array(p1) + t**2 * np.array(p2)


def resample(parts, n=STATIONS):
    """Joins (curve, hidden?) parts and samples n even stations: x, y, hidden."""
    pts = np.vstack([c for c, _ in parts])
    hid = np.concatenate([np.full(len(c), float(h)) for c, h in parts])
    step = np.hypot(*np.diff(pts, axis=0).T)
    keep = np.concatenate([[True], step > 1e-6])
    pts, hid = pts[keep], hid[keep]
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(pts, axis=0).T))])
    at = np.linspace(0, s[-1], n)
    smooth = [np.interp(at, s, pts[:, k]) for k in (0, 1)]
    return np.column_stack([*smooth, np.interp(at, s, hid)])


def open_stroke(lead, outer, inner):
    """A stroke whose root end the logo leaves open: both edges share the same hidden stations."""
    length = lambda c: np.hypot(*np.diff(c, axis=0).T).sum()
    hidden = max(3, round(STATIONS * length(lead) / (length(lead) + length(outer))))
    start = resample([(lead, 1)], hidden + 1)[:-1]
    return tuple(np.vstack([start, resample([(edge, 0)], STATIONS - hidden)]) for edge in (outer, inner))


def corners(sign):
    p = lambda x, y: np.array([AXIS - sign * (AXIS - x), y], float)
    return p


def petals_for(sign):
    p = corners(sign)
    root = p(886.5, 450.5)
    side = {}
    # Centre petal, this half: outer edge (two visible runs) and inner edge (the heart hole).
    low = between(outline, p(863, 425), p(817, 287))
    high = between(outline, p(818, 272), p(886.5, 106))
    side['centre'] = (
        resample([(bezier(root, p(873, 440), low[0]), 0), (low, 0), (high, 0)]),
        resample([(between(heart, p(886.5, 443), p(886.5, 159), sign), 0)]),
    )
    # Outer petal. "near" is the stroke beside the centre petal, "far" the lower one.
    top = between(outline, p(863, 425), p(656, 315))
    top_in = between(outline, p(886.5, 451), p(681, 328))
    far = between(outline, p(867, 446), p(656, 315))
    far_in = between(outline, p(867, 446), p(681, 328))
    side['outerNear'] = (resample([(bezier(root, p(873, 434), top[0]), 0), (top, 0)]), resample([(top_in, 0)]))
    lead = bezier(root, p(877, 449), far[0])
    side['outerFar'] = open_stroke(lead, far, far_in)
    # Inner petal: its near stroke continues behind the centre petal, its far stroke is open.
    near = between(outline, p(818, 272), p(758, 235))
    near_in = between(outline, p(817, 287), p(774, 256))
    open_ = between(outline, p(787, 335), p(758, 235))
    open_in = between(outline, p(787, 335), p(774, 256))
    side['innerNear'] = (
        resample([(bezier(root, p(862, 335), near[0]), 0), (near, 0)]),
        resample([(bezier(root, p(852, 345), near_in[0]), 0), (near_in, 0)]),
    )
    tail = bezier(root, p(812, 405), open_[0])
    side['innerFar'] = open_stroke(tail, open_, open_in)
    side['flame'] = resample([(between(flame, p(886.5, 426), p(886.5, 277), sign), 0)])
    return side


left, right = petals_for(1), petals_for(-1)
AX = AXIS - X0


def pack(curve, hidden=False):
    cols = [np.round(curve[:, 0] - X0, 2), np.round(curve[:, 1] - Y0, 2)]
    if hidden:
        cols.append(np.round(curve[:, 2], 2))
    return [float(v) for row in np.column_stack(cols) for v in row]


def stroke(pair):
    outer, inner = pair
    return {'outer': pack(outer), 'inner': pack(inner), 'hidden': [float(round(v, 2)) for v in outer[:, 2]]}


axis_line = np.column_stack([np.full(STATIONS, AXIS), left['flame'][:, 1], np.zeros(STATIONS)])
shapes = {
    'innerLeft': [stroke(left['innerNear']), stroke(left['innerFar'])],
    'innerRight': [stroke(right['innerNear']), stroke(right['innerFar'])],
    'outerLeft': [stroke(left['outerNear']), stroke(left['outerFar'])],
    'outerRight': [stroke(right['outerNear']), stroke(right['outerFar'])],
    'centre': [stroke(left['centre']), stroke(right['centre'])],
    'flame': [stroke((left['flame'], axis_line)), stroke((right['flame'], axis_line))],
}
body = json.dumps(shapes, separators=(',', ':')).replace('.0,', ',').replace('.0]', ']')
dest = CLIENT / 'src/components/LogoBlossom/lotusGeometry.js'
dest.write_text(
    '// Generated by scripts/logo-blossom/extract.py from the supplied logo. Do not edit by hand.\n'
    '// Units: source pixels of ayrish-jewels-logo.webp. Strokes run root to tip, flat [x, y, ...].\n'
    f'export const LOGO_SIZE = Object.freeze({{ width: {logo.shape[1]}, height: {logo.shape[0]} }});\n'
    f'export const LOTUS_ROOT = Object.freeze({{ x: {AX}, y: {450.5 - Y0} }});\n'
    f'export const STATIONS = {STATIONS};\n'
    f"export const lotusShapes = JSON.parse(\n  '{body}',\n);\n"
)
print('geometry', dest.stat().st_size, 'bytes; contours', [len(c) for c in contours[:4]])
