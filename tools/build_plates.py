"""Build the wide page plates and gallery crops from the v8 scene pictures.

Run from the repo root: python3 tools/build_plates.py   (needs Pillow and numpy)
The v8 originals are only read, never changed.
"""
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image, ImageFilter

W, H = 1026, 1662
BAND = (710, 1400)  # the sharp part of each v8 picture
CLEAR = ["morning-clear", "noon-clear", "dusk-clear", "night-clear"]
RAIN = ["morning-rain", "noon-rain", "dusk-rain", "night-rain", "night-rain-far"]
# Where the alligator is in each picture: left, top, right, bottom
GATOR = {
    "morning-clear": (535, 1275, 1026, 1385),
    "dusk-clear": (215, 1250, 830, 1395),
    "night-clear": (465, 1160, 870, 1350),
    "morning-rain": (580, 1215, 1026, 1398),
    "dusk-rain": (535, 1275, 1026, 1385),
    "night-rain": (250, 1255, 800, 1395),
    "night-rain-far": (440, 1130, 750, 1225),
}


def load(name):
    return np.asarray(Image.open(f"v8-{name}.jpg").convert("RGB")).astype(float)


def feather(box, r=22):
    m = np.zeros((H, W), np.uint8)
    x0, y0, x1, y1 = box
    right = W if x1 >= W else x1 - r
    m[y0 + r:y1 - r, x0 + r:right] = 255
    m = np.pad(m, r * 3, mode="edge")
    m = np.asarray(Image.fromarray(m).filter(ImageFilter.GaussianBlur(r / 2)))
    return m[r * 3:-r * 3, r * 3:-r * 3, None] / 255.0


def lum(a):
    return a @ np.array([0.299, 0.587, 0.114])


noon = load("noon-clear")
noon_l = lum(noon)


def tone_map(target, rows, skip=None):
    """Recolor the noon picture with the tones of `target`."""
    ok = np.zeros((H, W), bool)
    ok[rows[0]:rows[1]] = True
    if skip:
        x0, y0, x1, y1 = skip
        ok[y0:y1, x0:x1] = False
    bins = np.linspace(0, 255, 33)
    idx = np.digitize(noon_l, bins)
    xs, ys = [], []
    for b in range(1, 34):
        s = ok & (idx == b)
        if s.sum() > 150:
            xs.append(noon_l[s].mean())
            ys.append(np.median(target[s], axis=0))
    ys = np.array(ys)
    return np.stack([np.interp(noon_l, xs, ys[:, c]) for c in range(3)], -1)


def sink_tail(center, side, box, fade=130):
    """Let a body that runs off the right edge slip under the water instead."""
    if box[2] < W:
        return center
    t = np.clip((W - 10 - np.arange(W)) / fade, 0, 1)[None, :, None]
    t = t * t * (3 - 2 * t)
    return center * t + side * (1 - t)


def no_streaks(a):
    """Remove the painted rain streaks; the page draws moving rain instead."""
    # Streaks are thin and near vertical, so a sideways median drops them
    # and keeps the long glints on the water and the alligator's back.
    calm = np.median([np.roll(a, k, axis=1) for k in range(-7, 8)], axis=0)
    hit = Image.fromarray(((lum(a) - lum(calm)) > 22).astype(np.uint8) * 255)
    m = np.asarray(hit.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1)))
    m = m[..., None] / 255.0
    return a * (1 - m) + calm * m


def widen(center, side):
    """Mirror the side picture on both edges so the cypress line continues."""
    pano = np.concatenate([side[:, ::-1], center, side[:, ::-1]], axis=1)
    im = Image.fromarray(pano.clip(0, 255).astype(np.uint8))
    return im.resize((2400, round(2400 * H / (3 * W))), Image.LANCZOS)


def build(name):
    src = load(name)
    box = GATOR.get(name)
    if name in CLEAR:
        center, side = src, src
        if box:  # keep the alligator out of the mirrored sides
            x0, y0, x1, y1 = box
            m = feather((x0 - 50, y0 - 45, min(W, x1 + 50), y1 + 45))
            side = src * (1 - m) + tone_map(src, (1000, H), box) * m
            center = sink_tail(src, side, box)
    else:
        side = center = tone_map(src, BAND, box)
        if box:
            m = feather(box)
            center = sink_tail(side * (1 - m) + no_streaks(src) * m, side, box)
    widen(center, side).save(f"site/plates/{name}.webp", quality=76, method=6)
    crop = Image.open(f"v8-{name}.jpg").convert("RGB").crop((0, BAND[0], W, BAND[1]))
    crop.resize((720, 484), Image.LANCZOS).save(f"site/frames/{name}.webp", quality=80, method=6)


if __name__ == "__main__":
    with ProcessPoolExecutor(3) as pool:
        list(pool.map(build, CLEAR + RAIN))
