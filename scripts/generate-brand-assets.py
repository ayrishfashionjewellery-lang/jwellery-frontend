"""Derives every AYRISH JEWELS brand asset from the one supplied original.

The artwork is never redrawn, recoloured or upscaled. The white background is removed by solving
`original = alpha * ink + (1 - alpha) * white` per pixel, so edges keep their anti-aliasing and the
gold gradient keeps its exact values; everything else is a crop or a downscale of that master.

Usage (Pillow, NumPy and SciPy required; not part of the application build):
    python3 scripts/generate-brand-assets.py
"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'shared/brand/source/ayrish-jewels-logo-original.png'
BUNDLED = ROOT / 'shared/brand/assets'
CLIENT = ROOT / 'client/public'
ADMIN = ROOT / 'admin/public'

IVORY = (0xFA, 0xF8, 0xF3)
SYMBOL_BOTTOM = 478  # source row in the gap between the lotus and AYRISH
LOGO_WIDTHS = (220, 330, 660)
SYMBOL_WIDTHS = (72, 144, 288)


def remove_white(image):
    source = np.asarray(image.convert('RGB')).astype(float)
    depth = 255 - source.min(axis=2)
    solid = depth > 150
    interior = ndimage.binary_erosion(solid, iterations=2)
    # Hairlines vanish under erosion: keep the darkest ridge of each as its ink sample.
    ridge = solid & (depth >= ndimage.maximum_filter(depth, 5) - 6)
    ridge &= ~ndimage.binary_dilation(interior, iterations=3)
    nearest = ndimage.distance_transform_edt(
        ~(interior | ridge), return_distances=False, return_indices=True
    )
    ink = source[nearest[0], nearest[1]]
    span = 255 - ink
    alpha = np.clip(((255 - source) * span).sum(axis=2) / (span * span).sum(axis=2), 0, 1)
    # Compression noise away from the artwork is background, not logo.
    alpha[~ndimage.binary_dilation(depth > 30, iterations=2)] = 0
    alpha[alpha < 0.02] = 0
    opaque = interior | (alpha >= 0.97)
    alpha[opaque] = 1
    rgb = np.where(opaque[..., None], source, ink)
    result = np.dstack([rgb, alpha * 255]).round().astype('uint8')
    result[alpha == 0] = 0

    a = result[..., 3:] / 255
    error = np.abs(result[..., :3] * a + 255 * (1 - a) - source).max(axis=2)
    assert error.max() < 20 and error.mean() < 0.1, 'extraction no longer matches the original'
    return Image.fromarray(result)


def trim(image):
    return image.crop(image.getchannel('A').getbbox())


def scaled(image, width):
    assert width <= image.width, 'never upscale the logo'
    return image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)


def on_canvas(image, size, width, background=None):
    canvas = Image.new('RGBA', size, (*background, 255) if background else (0, 0, 0, 0))
    art = scaled(image, width)
    canvas.alpha_composite(art, ((size[0] - art.width) // 2, (size[1] - art.height) // 2))
    return canvas.convert('RGB') if background else canvas


def save(image, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    options = {'lossless': True, 'method': 6} if path.suffix == '.webp' else {'optimize': True}
    image.save(path, **options)
    print(f'{path.relative_to(ROOT)}  {image.width}x{image.height}  {path.stat().st_size} B')


def main():
    original = Image.open(SOURCE)
    cut = remove_white(original)
    logo = trim(cut)
    symbol = trim(cut.crop((0, 0, cut.width, SYMBOL_BOTTOM)))

    # Bundled by Vite (hashed names, immutable caching); rendered by shared/brand/BrandLogo.jsx.
    save(logo, BUNDLED / 'logo-full.webp')
    for width in LOGO_WIDTHS:
        save(scaled(logo, width), BUNDLED / f'logo-{width}.webp')
    save(symbol, BUNDLED / 'symbol-full.webp')
    for width in SYMBOL_WIDTHS:
        save(scaled(symbol, width), BUNDLED / f'symbol-{width}.webp')

    # Stable URLs for crawlers, browsers and installed apps.
    save(logo, CLIENT / 'brand/ayrish-jewels-logo.png')
    save(on_canvas(logo, (1200, 630), 700, IVORY), CLIENT / 'brand/ayrish-jewels-share.png')
    save(on_canvas(symbol, (192, 192), 148, IVORY), CLIENT / 'brand/icon-192.png')
    save(on_canvas(symbol, (512, 512), 394, IVORY), CLIENT / 'brand/icon-512.png')
    # Maskable: the whole lotus stays inside the central 80% safe circle.
    save(on_canvas(symbol, (512, 512), 310, IVORY), CLIENT / 'brand/icon-maskable-512.png')
    for public in (CLIENT, ADMIN):
        icons = {size: on_canvas(symbol, (size, size), size) for size in (16, 32, 48)}
        for size, icon in icons.items():
            save(icon, public / f'brand/favicon-{size}.png')
        icons[48].save(
            public / 'favicon.ico',
            sizes=[(size, size) for size in icons],
            append_images=[icons[16], icons[32]],
        )
        save(on_canvas(symbol, (180, 180), 138, IVORY), public / 'brand/apple-touch-icon.png')


if __name__ == '__main__':
    main()
