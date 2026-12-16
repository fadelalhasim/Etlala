"""Builds the traditional Palestinian garment cuts used by the city dresses.

    blender -b --factory-startup --python web/tools/make_thobes.py -- [cut ids]

These garments are cut flat: a straight front and back, side gores that widen to
the hem, and sleeves set on square. Embroidery is placed on that flat cloth, so
each vertex also stores its distance from the centre line before it was draped.
The site draws the fabric in real centimetres and the folds follow.

Cuts follow the pieces listed in web/src/heritage.ts.
"""
import math
import sys
from pathlib import Path

import numpy as np

sys.argv, requested = [a for a in sys.argv if a != "--"], sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_gowns as kit  # noqa: E402

COLS = kit.COLS
# --keep reworks the coat from its last simulation instead of dropping it again.
KEEP = "--keep" in requested
requested = [a for a in requested if a != "--keep"]
TOP = 1.452
PIN_Y = 1.335


def flat_rows(hem_y, hem_half_width, hem_half_depth, rows, start_y=None, offset=0.006):
    """The garment held open as it was cut, before gravity."""
    theta = kit.angles()
    start = TOP if start_y is None else start_y
    y = np.linspace(start, hem_y, rows)
    grid = np.empty((rows, COLS, 3))
    anchor_y = min(PIN_Y, start)
    w0 = np.interp(anchor_y, kit._Y, kit._W) + offset + 0.004
    d0 = np.interp(anchor_y, kit._Y, kit._D) + offset + 0.010
    for r, height in enumerate(y):
        fitted = kit.body(theta, np.full(COLS, height), offset)
        if height >= anchor_y:
            grid[r] = fitted
            continue
        t = (anchor_y - height) / (anchor_y - hem_y)
        w = w0 + (hem_half_width - w0) * t
        d = d0 + (hem_half_depth - d0) * t ** 0.8
        ripple = 1 + 0.012 * np.sin(theta * 7 + 1.3) * t + 0.008 * np.sin(theta * 11 + t * 3) * t
        loose = np.stack([w * np.sin(theta) * ripple, np.full(COLS, height), d * np.cos(theta) * ripple], axis=-1)
        # Meet the fitted shoulder smoothly, and never cut inside the body.
        near = np.clip(t * 9, 0, 1)[None]
        mixed = fitted * (1 - near) + loose * near
        inside = np.hypot(mixed[:, 0], mixed[:, 2]) < np.hypot(fitted[:, 0], fitted[:, 2])
        grid[r] = np.where(inside[:, None], fitted, mixed)
    pinned = int(np.sum(y >= anchor_y))
    return grid, max(pinned, 2)


def across(grid, closed=True):
    """Distance along the uncut cloth from the centre front (or back) of each row."""
    steps = np.linalg.norm(np.roll(grid, -1, 1) - grid, axis=-1)
    cols = grid.shape[1]
    out = np.zeros(grid.shape[:2])
    half = cols // 2
    quarter = cols // 4
    for centre in (0, half):
        for k in range(1, quarter + 1):
            out[:, (centre + k) % cols] = out[:, (centre + k - 1) % cols] + steps[:, (centre + k - 1) % cols]
            out[:, (centre - k) % cols] = out[:, (centre - k + 1) % cols] + steps[:, (centre - k) % cols]
    return out


def downward(grid):
    """Length of cloth from the shoulder to each row, along the centre front."""
    steps = np.linalg.norm(np.diff(grid[:, 0], axis=0), axis=-1)
    return np.concatenate([[0], np.cumsum(steps)])


def legs_hull():
    return kit.add_mesh("body", kit.form_grid(0.0, 1.56, 90, 0.0))


def settle(grid, pinned, colliders, frames=95, stiff=1.6, closed=True, extra_pins=()):
    if extra_pins:
        return kit.simulate(grid, pinned, colliders, frames, stiff, closed=closed)
    return kit.simulate(grid, pinned, colliders, frames, stiff, closed=closed)


def arm(side, t):
    """Arms held a little away from the body, so the sleeves can be read."""
    tuck = np.clip(1 - t / 0.10, 0, 1) ** 1.6
    x = side * (0.150 + 0.315 * t - 0.050 * tuck)
    y = 1.392 - 0.430 * t - 0.020 * np.sin(t * math.pi) + 0.008 * tuck
    z = -0.010 + 0.045 * t ** 1.6
    return np.stack([x, y, z], axis=-1)


# How far the point of the sleeve hangs below the arm, in metres. Measured on the
# museum photographs against their published lengths: about 48 cm on the Jerusalem
# and Hebron pieces, 75 cm and more on Beersheba, Ramallah and Jericho.
WING = {"winged": 0.48, "long": 0.76}
LENGTH = {"narrow": 1.0, "short": 0.62, "winged": 0.96, "long": 0.96}


def sleeve(side, kind, rows=72, cols=80):
    """The sleeve as cut, before it falls. Column 0 runs along the top of the arm."""
    phi = np.arange(cols) / cols * math.tau
    end = LENGTH[kind]
    t = np.linspace(0, end, rows)
    centre = arm(side, t)
    tangent = np.gradient(centre, axis=0)
    tangent /= np.linalg.norm(tangent, axis=1, keepdims=True)
    forward = np.array([0.0, 0.0, 1.0])
    up = np.cross(forward, tangent) * side
    up /= np.linalg.norm(up, axis=1, keepdims=True)
    up = np.where(up[:, 1:2] < 0, -up, up)
    fwd = np.cross(tangent, up) * -side
    under = (1 - np.cos(phi)) / 2
    # Cut flat: about 16 cm deep at the armhole and 12 cm at the cuff.
    radius = np.interp(t, [0, 0.03, 0.10, 0.5, 1.0], [0.040, 0.054, 0.064, 0.056, 0.044])
    if kind == "short":
        radius = radius * 1.15
    grid = centre[:, None] + radius[:, None, None] * (up[:, None] * np.cos(phi)[None, :, None] + fwd[:, None] * np.sin(phi)[None, :, None])
    if kind in WING:
        # The irdan: a triangle of cloth below the arm, running to a point at the wrist.
        open_up = np.clip((t - 0.10) / (end - 0.10), 0, 1)[:, None]
        fall = under[None] ** 1.5 * open_up ** 1.15
        grid[..., 1] -= WING[kind] * fall
        flat = 1 - 0.62 * under[None] * open_up
        grid[..., 2] = centre[:, None, 2] + (grid[..., 2] - centre[:, None, 2]) * flat
        grid[..., 2] += 0.018 * np.sin(open_up * 8 + under[None] * 4) * fall
    return kit.outward(grid, centre)


def make_sleeves():
    """Drops each sleeve over an arm, so it creases and hangs as cloth does."""
    pieces = []
    for kind in ("narrow", "short", "winged", "long"):
        kit.reset()
        start = sleeve(1, kind)
        t = np.linspace(-0.06, 1.04, 48)
        bone = arm(1, np.clip(t, 0, None))
        bone[:, 0] += np.minimum(t, 0) * 0.3
        phi = np.arange(20) / 20 * math.tau
        thick = np.interp(t, [0, 0.5, 1], [0.042, 0.034, 0.025])
        limb = bone[:, None] + thick[:, None, None] * np.stack([0.75 * np.cos(phi), 0.62 * np.cos(phi), np.sin(phi)], axis=-1)[None]
        # The arm must face out, or cloth is pushed into it instead of resting on it.
        settled = kit.simulate(start, 7, [kit.add_mesh("arm", kit.outward(limb, bone))], 70, 1.4, mass=0.15)
        settled = kit.relax(settled, 2, 5)
        for label, sign in (("L", -1), ("R", 1)):
            grid = settled * np.array([sign, 1, 1])
            piece = dict(name=f"{kind}{label}", grid=kit.outward(grid, arm(sign, np.linspace(0, LENGTH[kind], len(grid)))), closed=True)
            kit.occlusion([piece])
            pieces.append(piece)
    kit.save("sleeves", pieces)


def pack_flat(piece):
    """Adds the uncut cloth coordinates the embroidery is drawn in."""
    piece["flat"] = (piece.pop("across"), piece.pop("down"))
    return piece


def save(name, pieces):
    kit.save(name, pieces)
    path = kit.OUT / f"{name}.gown"
    manifest_path = kit.OUT / "models.json"
    manifest = kit.json.loads(manifest_path.read_text())
    blob = bytearray(path.read_bytes())
    for piece, entry in zip(pieces, manifest[name]):
        if "flat" not in piece:
            continue
        distance, down = piece["flat"]
        entry["flatAt"] = len(blob)
        entry["down"] = [round(float(v), 4) for v in down]
        blob += np.round(np.clip(distance, 0, 1) * 65535).astype("<u2").tobytes()
    path.write_bytes(bytes(blob))
    manifest_path.write_text(kit.json.dumps(manifest, separators=(",", ":"), sort_keys=True))


def finish(name, pieces):
    form = dict(name="form", grid=kit.form_grid(0.95, 1.56, 60, -0.002), closed=True)
    kit.occlusion(pieces + [form])
    save(name, [pack_flat(p) if "across" in p else p for p in pieces])


def body_piece(start, dropped, pinned, name="body"):
    return dict(name=name, grid=kit.relax(dropped, 2, pinned), closed=True, across=across(start), down=downward(start))


def skirt_hull(width, depth, top=1.02, low=0.03):
    """Underskirts. They keep the side gores open, so the work on them can be seen."""
    theta = kit.angles(96)
    y = np.linspace(top, low, 40)
    t = (top - y) / (top - low)
    w = np.interp(y, kit._Y, kit._W) * (1 - t) + width * t
    d = np.interp(y, kit._Y, kit._D) * (1 - t) + depth * t
    w = np.maximum(w, np.interp(y, kit._Y, kit._W))
    d = np.maximum(d, np.interp(y, kit._Y, kit._D))
    return kit.add_mesh("hull", np.stack([w[:, None] * np.sin(theta), np.broadcast_to(y[:, None], (40, 96)), d[:, None] * np.cos(theta)], axis=-1))


def make_plain(name, hem_y, width, depth, hull):
    kit.reset()
    start, pinned = flat_rows(hem_y, width, depth, 112)
    dropped = settle(start, pinned, [legs_hull(), skirt_hull(*hull), kit.floor()])
    finish(name, [body_piece(start, dropped, pinned)])


def make_belted():
    """Gathered by a sash, with the cloth above it blousing over."""
    kit.reset()
    start, pinned = flat_rows(0.07, 0.40, 0.17, 112)
    theta = kit.angles()
    y = start[:, 0, 1]
    waist = 1.085
    for r, height in enumerate(y):
        if height >= PIN_Y:
            continue
        snug = kit.body(theta, np.full(COLS, height), 0.012)
        gather = 0.010 * np.cos(theta * 26)
        snug[:, 0] += gather * np.sin(theta)
        snug[:, 2] += gather * np.cos(theta)
        if height > waist:
            t = (PIN_Y - height) / (PIN_Y - waist)
            puff = 0.050 * math.sin(t * math.pi) ** 0.8
            out = np.stack([np.sin(theta), np.zeros(COLS), np.cos(theta)], axis=-1)
            start[r] = snug + out * puff
        else:
            t = min(1.0, (waist - height) / 0.30)
            start[r] = snug * (1 - t) + start[r] * t
    flat_start, _ = flat_rows(0.07, 0.40, 0.17, 112)
    rows_above = int(np.sum(y >= waist - 0.012))
    # Everything down to the sash is already in place. Only the skirt falls.
    skirt = settle(start[rows_above - 2:], 2, [legs_hull(), skirt_hull(0.36, 0.16), kit.floor()], stiff=1.4)
    full = np.concatenate([start[:rows_above - 2], skirt])
    piece = dict(name="body", grid=kit.relax(full, 2, 8), closed=True, across=across(flat_start), down=downward(flat_start))
    band_y = np.linspace(waist + 0.048, waist - 0.048, 12)
    sash = np.stack([kit.body(theta, np.full(COLS, v), 0.024 + 0.005 * math.sin(i / 11 * math.pi) + 0.0016 * math.sin(i * 2.4)) for i, v in enumerate(band_y)])
    finish("belted", [piece, dict(name="sash", grid=sash, closed=True)])


def make_jericho():
    """Two to three times the wearer's height, drawn up through a belt and folded over."""
    kit.reset()
    low, low_pins = flat_rows(0.03, 0.46, 0.27, 84, start_y=1.07, offset=0.012)
    inner = settle(low, low_pins, [legs_hull(), kit.floor()], stiff=1.0)
    inner = kit.relax(inner, 2, low_pins)
    kit.reset()
    high, high_pins = flat_rows(0.40, 0.58, 0.31, 104)
    colliders = [legs_hull(), kit.add_mesh("inner", inner)]
    outer = settle(high, high_pins, colliders, stiff=1.0)
    # The lower edge is a fold, not a hem, so it rolls under.
    outer = kit.relax(outer, 2, high_pins)
    roll = np.linspace(0, 1, 7)[1:]
    edge = outer[-1]
    inward = -np.stack([edge[:, 0], np.zeros(COLS), edge[:, 2]], axis=-1)
    inward /= np.maximum(np.linalg.norm(inward, axis=1, keepdims=True), 1e-6)
    tucked = np.stack([edge + inward * 0.040 * math.sin(k * math.pi / 2) + np.array([0, -0.016 * math.sin(k * math.pi) + 0.05 * max(0, k - 0.5), 0]) for k in roll])
    full = np.concatenate([outer, tucked])
    flat = np.concatenate([high, np.repeat(high[-1:], len(roll), 0)])
    down = downward(high)
    down = np.concatenate([down, down[-1] + roll * 0.05])
    finish("jericho", [
        dict(name="body", grid=full, closed=True, across=across(flat), down=down),
        dict(name="under", grid=inner, closed=True),
    ])


def clear_of(grid, inner, gap):
    """Moves cloth outward wherever it has sunk into the garment beneath it."""
    bins = 360
    heights = np.linspace(0, 1.46, 147)
    reach = np.zeros((147, bins))
    angle = np.arctan2(inner[..., 0], inner[..., 2]) % math.tau
    radius = np.hypot(inner[..., 0], inner[..., 2])
    for r in range(inner.shape[0]):
        order = np.argsort(angle[r])
        around = np.interp(np.arange(bins) / bins * math.tau, angle[r][order], radius[r][order], period=math.tau)
        nearest = np.argmin(np.abs(heights - inner[r, :, 1].mean()))
        for k in range(max(0, nearest - 2), min(147, nearest + 3)):
            reach[k] = np.maximum(reach[k], around)
    row = np.clip(np.round(grid[..., 1] / 0.01).astype(int), 0, 146)
    column = np.round((np.arctan2(grid[..., 0], grid[..., 2]) % math.tau) / math.tau * bins).astype(int) % bins
    needed = reach[row, column] + gap
    current = np.hypot(grid[..., 0], grid[..., 2])
    scale = np.maximum(1, needed / np.maximum(current, 1e-6))
    out = grid.copy()
    out[..., 0] *= scale
    out[..., 2] *= scale
    return out


def make_coat():
    """The northern jillaye: open from the chest to the hem, worn over another dress."""
    kit.reset()
    base, base_pins = flat_rows(0.07, 0.34, 0.19, 96)
    under = kit.saved_grid("coat", "body") if KEEP else kit.relax(settle(base, base_pins, [legs_hull(), skirt_hull(0.27, 0.16), kit.floor()], stiff=1.2), 2, base_pins)
    kit.reset()
    closed, pins = flat_rows(0.21, 0.42, 0.22, 104, offset=0.014)
    theta = kit.angles()
    # Open the ring at the front. The edges part a little more toward the hem.
    start = np.empty_like(closed)
    y = closed[:, 0, 1]
    for r, height in enumerate(y):
        gap = 0.10 + 0.20 * np.clip((1.30 - height) / 1.1, 0, 1)
        spread = gap + np.linspace(0, 1, COLS) * (math.tau - 2 * gap)
        for axis in range(3):
            start[r, :, axis] = np.interp(spread, np.append(theta, math.tau), np.append(closed[r, :, axis], closed[r, 0, axis]))
    dropped = kit.saved_grid("coat", "coat") if KEEP else kit.simulate(start, pins, [legs_hull(), kit.add_mesh("under", under), kit.floor()], 95, 4.0, closed=False)
    # An open coat drifts to one side as it falls. Averaging it with its mirror image hangs it straight.
    dropped = (dropped + dropped[:, ::-1] * np.array([-1, 1, 1])) / 2
    # Averaging leaves ragged folds. Smooth them, then lift the coat off the dress below.
    dropped = kit.relax(dropped, 26, pins, closed=False)
    for _ in range(3):
        dropped = kit.relax(clear_of(dropped, under, 0.016), 3, pins, closed=False)
    dropped = clear_of(dropped, under, 0.010)
    steps = np.linalg.norm(np.diff(start, axis=1), axis=-1)
    length = np.concatenate([np.zeros((len(start), 1)), np.cumsum(steps, axis=1)], axis=1)
    # Here the distance runs from the opening edge, then from the centre back.
    half = COLS // 2
    distance = np.empty((len(start), COLS))
    quarter = COLS // 4
    for k in range(COLS):
        mirrored = min(k, COLS - 1 - k)
        if mirrored <= quarter:
            distance[:, k] = length[:, mirrored]
        else:
            distance[:, k] = np.abs(length[:, k] - (length[:, half - 1] + length[:, half]) / 2)
    coat = dict(name="coat", grid=kit.relax(dropped, 2, pins, closed=False), closed=False, across=distance, down=downward(start[:, ::-1]))
    finish("coat", [coat, dict(name="body", grid=under, closed=True, across=across(base), down=downward(base))])


# Hem widths come from the pieces too: 1.3 to 2 metres around, not a full skirt.
MAKE = {
    "sleeves": make_sleeves,
    "thobe": lambda: make_plain("thobe", 0.07, 0.40, 0.165, (0.36, 0.155)),
    "slim": lambda: make_plain("slim", 0.06, 0.35, 0.155, (0.31, 0.148)),
    "belted": make_belted,
    "jericho": make_jericho,
    "coat": make_coat,
}

for target in requested or MAKE:
    print(target, flush=True)
    MAKE[target]()
