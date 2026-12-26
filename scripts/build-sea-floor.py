#!/usr/bin/env python3
"""Writes assets/sea-floor.db, the sea floor drawn over the water (src/seaFloor.ts): lighter over the shelves along the
coasts, darker in the deep basins and trenches, with the slopes of the ridges and seamounts shaded. It's painted in Vivid's
own blue (GROUNDS in src/ground.ts, read in place) and clear over the land and along the coasts, where the water under it is
the same light blue as a shelf (Vivid's `shallows`, which this checks), so the coasts are the map's own.

It's a PMTiles archive, named .db because Metro and Jest take a file with that ending as an asset in every Expo app, with
nothing to set up (Metro doesn't know .pmtiles).

    uv run --with numpy --with pillow --with pmtiles scripts/build-sea-floor.py [countries.json] [cache folder]

The depths are NOAA's ETOPO1 (public domain), read from the elevation tiles AWS hosts as open data (Mapzen's Terrarium
tiles, whose oceans are ETOPO1 at these zooms). The coasts are How Big?'s src/data/countries-10m.json (Natural Earth's 10m
countries, the big lakes cut out, public domain). Run it again if Vivid's water changes, or to change how the sea floor looks.
"""
import io, json, os, re, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image, ImageDraw
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer

HERE = os.path.dirname(os.path.abspath(__file__))
LAND = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~/Developer/HowBig/src/data/countries-10m.json')
CACHE = sys.argv[2] if len(sys.argv) > 2 else None
OUT = os.path.join(HERE, '../assets/sea-floor.db')
DEPTHS = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'

TILE = 512
# The closest tiles' zoom: 4,096 points across the world, past which the picture is drawn larger and then fades out.
MAX_ZOOM = 3
SOURCE_ZOOM = 4  # 256 points a tile, so the same 4,096
WORLD = TILE << MAX_ZOOM
# Below this the smooth deep sea shows where one tile meets the next, zoomed in.
QUALITY = 85

# How light or dark the sea is at each depth, from -1 (black) to 1 (the light blue); 0 is the water's own color.
RAMP = [(-10500, -0.55), (-7500, -0.35), (-5600, -0.1), (-4300, 0.0), (-3000, 0.09), (-1500, 0.19), (-250, 0.35), (0, 0.384)]
# How far each part of the color goes toward white at 1: less red than blue and green, so a light sea stays blue.
LIGHTEN = (0.62, 0.8, 0.75)
# The slopes, lit from the north-west: how steep they're drawn, and how much light and shade they add.
STEEPNESS = 26
SHADE = 0.31
# How much the depths are smoothed first, in points at the equator: their finest grain is noise from the ships that sounded
# them.
GRAIN = 0.8
# The map's tiles stop at 85 degrees and a globe's cap is their last row stretched to the pole, where anything in it is a
# starburst: the sea floor levels out between these to the depth it has at the top, past TOP_FROM, where it's all open sea.
# From 82 it showed as a smooth disc on the Arctic; from 74 it darkens the shallows off Siberia.
LEVEL_FROM = 78.0
LEVEL_BY = 84.6
TOP_FROM = 84.0


def tile(at):
    x, y = at
    kept = CACHE and os.path.join(CACHE, f'{SOURCE_ZOOM}-{x}-{y}.png')
    if kept and os.path.exists(kept):
        data = open(kept, 'rb').read()
    else:
        with urllib.request.urlopen(DEPTHS.format(z=SOURCE_ZOOM, x=x, y=y), timeout=60) as got:
            data = got.read()
        if kept:
            os.makedirs(CACHE, exist_ok=True)
            open(kept, 'wb').write(data)
    r, g, b = np.asarray(Image.open(io.BytesIO(data)).convert('RGB'), dtype=np.float32).transpose(2, 0, 1)
    return x, y, r * 256 + g + b / 256 - 32768


def heights():
    whole = np.zeros((WORLD, WORLD), np.float32)
    across = 1 << SOURCE_ZOOM
    with ThreadPoolExecutor(12) as pool:
        for x, y, part in pool.map(tile, [(x, y) for x in range(across) for y in range(across)]):
            whole[y * 256 : y * 256 + 256, x * 256 : x * 256 + 256] = part
    return whole


def sea():
    """1 on the water and 0 on the land, smoothed at the coasts."""
    big = WORLD * 2
    image = Image.new('L', (big, big), 255)
    draw = ImageDraw.Draw(image)

    def point(lon, lat, shift):
        lat = np.radians(min(85.0511, max(-85.0511, lat)))
        return ((lon + 180) / 360 * big + shift, (0.5 - np.log(np.tan(np.pi / 4 + lat / 2)) / (2 * np.pi)) * big)

    for feature in json.load(open(LAND))['features']:
        shape = feature['geometry']
        for rings in [shape['coordinates']] if shape['type'] == 'Polygon' else shape['coordinates']:
            lons = [p[0] for p in rings[0]]
            # A place drawn past the 180th meridian is drawn again on the other side of it.
            for shift in [0] + ([-big] if max(lons) > 180 else []) + ([big] if min(lons) < -180 else []):
                for i, ring in enumerate(rings):
                    draw.polygon([point(lon, lat, shift) for lon, lat in ring], fill=0 if i == 0 else 255)
    return np.asarray(image.resize((WORLD, WORLD), Image.BOX), np.float32) / 255


def half(a):
    return (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4


def latitudes(size):
    return np.arctan(np.sinh(np.pi * (1 - 2 * (np.arange(size) + 0.5) / size)))


def smooth(height):
    """The depths smoothed as much everywhere on the globe, so over more of the map toward the poles, and level by the top."""
    size = height.shape[0]
    lat = latitudes(size)
    spread = GRAIN / np.cos(lat)
    depth = np.minimum(height, 0)
    # Along each row, round the world.
    turns = np.fft.rfftfreq(size)
    along = np.exp(-2 * (np.pi * spread[:, None] * turns[None]) ** 2).astype(np.float32)
    depth = np.fft.irfft(np.fft.rfft(depth, axis=1) * along, size, axis=1).astype(np.float32)
    # Then from row to row.
    rows = np.arange(size)
    across = np.exp(-((rows[None] - rows[:, None]) ** 2) / (2 * spread[:, None] ** 2)).astype(np.float32)
    depth = (across / across.sum(axis=1, keepdims=True)) @ depth
    level = np.clip((np.degrees(lat) - LEVEL_FROM) / (LEVEL_BY - LEVEL_FROM), 0, 1)
    level = (level * level * (3 - 2 * level))[:, None].astype(np.float32)
    top = depth[np.degrees(lat) > TOP_FROM].mean()
    return depth * (1 - level) + top * level


def light(height, zoom):
    """The sea floor's light and dark at a zoom, -1 to 1."""
    size = height.shape[0]
    depth = np.minimum(height, 0)
    tone = np.interp(depth, [d for d, _ in RAMP], [t for _, t in RAMP]).astype(np.float32)
    step = (40075017 / size * np.cos(latitudes(size)))[:, None]
    # The world wraps east to west.
    wide = np.concatenate([depth[:, -1:], depth, depth[:, :1]], axis=1)
    dx = (wide[:, 2:] - wide[:, :-2]) / (2 * step)
    dy = np.gradient(depth, axis=0) / step
    # Seen from farther off, a slope is averaged away: drawn steeper, it shows as much at every zoom.
    steep = STEEPNESS * 1.45 ** (MAX_ZOOM - zoom)
    dx, dy = dx * steep, dy * steep
    # Lit from the north-west, 45 degrees up: more than level ground gets, or less.
    lit = (dx + dy + np.sqrt(2)) / (2 * np.sqrt(1 + dx * dx + dy * dy)) - np.sqrt(0.5)
    return np.clip(tone + SHADE * lit, -1, 1)


def vivid(name):
    """One of Vivid's colors, out of src/ground.ts."""
    source = open(os.path.join(HERE, '../src/ground.ts')).read()
    found = re.search(r"vivid: \{[^\n]*?\b%s: '#([0-9a-f]{6})'" % name, source)
    return found and [int(found[1][at : at + 2], 16) for at in (0, 2, 4)]


def paint(tone, water):
    """The water's color at a light or dark, a part at a time."""
    return [np.where(tone > 0, part + (255 - part) * tone * LIGHTEN[at], part * (1 + tone)) for at, part in enumerate(water)]


def picture(height, open_sea, zoom, water):
    colors = np.stack(paint(light(height, zoom), water), axis=2)
    # Nothing at the coast itself, and all of it a point off.
    clear = np.clip((blur(open_sea, 0.7) - 0.6) / 0.38, 0, 1)
    return np.concatenate([np.round(colors), np.round(clear[..., None] * 16) * 255 / 16], axis=2).astype(np.uint8)


def blur(a, spread):
    reach = int(3 * spread + 0.5)
    weights = np.exp(-(np.arange(-reach, reach + 1) ** 2) / (2 * spread * spread))
    weights /= weights.sum()
    wide = np.pad(a, ((0, 0), (reach, reach)), mode='wrap')
    a = sum(w * wide[:, i : i + a.shape[1]] for i, w in enumerate(weights))
    tall = np.pad(a, ((reach, reach), (0, 0)), mode='edge')
    return sum(w * tall[i : i + a.shape[0]] for i, w in enumerate(weights)).astype(np.float32)


def packed(whole, x, y):
    data = io.BytesIO()
    Image.fromarray(whole[y * TILE : (y + 1) * TILE, x * TILE : (x + 1) * TILE], 'RGBA').save(data, 'WEBP', quality=QUALITY, method=4)
    return data.getvalue()


def main():
    water = vivid('water')
    shelf = [round(float(part)) for part in paint(np.float32(RAMP[-1][1]), water)]
    if vivid('shallows') != shelf:
        sys.exit("Vivid's shallows should be #%02x%02x%02x, the color of a shelf at the coast" % tuple(shelf))
    height, open_sea = smooth(heights()), sea()
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    tiles = []
    for zoom in range(MAX_ZOOM, -1, -1):
        whole = picture(height, open_sea, zoom, water)
        with ThreadPoolExecutor(6) as pool:
            tiles += pool.map(lambda at: (zxy_to_tileid(zoom, *at), packed(whole, *at)), [(x, y) for x in range(1 << zoom) for y in range(1 << zoom)])
        if zoom:
            height, open_sea = half(height), half(open_sea)
    with open(OUT, 'wb') as out:
        writer = Writer(out)
        for at, data in sorted(tiles):
            writer.write_tile(at, data)
        writer.finalize({'tile_type': TileType.WEBP, 'tile_compression': Compression.NONE, 'min_zoom': 0, 'max_zoom': MAX_ZOOM, 'min_lon_e7': -1800000000, 'min_lat_e7': -850511287, 'max_lon_e7': 1800000000, 'max_lat_e7': 850511287, 'center_zoom': 0, 'center_lon_e7': 0, 'center_lat_e7': 0}, {'name': 'Sea floor', 'attribution': 'NOAA ETOPO1'})
    print(len(tiles), 'tiles,', os.path.getsize(OUT), 'bytes')


if __name__ == '__main__':
    main()
