import base64
import io
import json
import wave
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy.interpolate import splev, splprep
from skimage.morphology import skeletonize


ROOT_DIR = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT_DIR / "assets"
SIZE = 1024
BUNDLE_SIZE = 832


def load_and_standardize(path: Path, size: int = SIZE) -> np.ndarray:
    """Load image as BGR uint8 and resize/pad squarely onto #000000."""
    img = cv2.imread(str(path), cv2.IMREAD_COLOR)
    if img is None:
        raise FileNotFoundError(f"Could not read image: {path}")
    h, w = img.shape[:2]
    scale = min(size / w, size / h)
    nw, nh = int(round(w * scale)), int(round(h * scale))
    interp = cv2.INTER_AREA if scale < 1.0 else cv2.INTER_LANCZOS4
    resized = cv2.resize(img, (nw, nh), interpolation=interp)
    canvas = np.zeros((size, size, 3), dtype=np.uint8)
    x0 = (size - nw) // 2
    y0 = (size - nh) // 2
    canvas[y0 : y0 + nh, x0 : x0 + nw] = resized
    return canvas


def align_wink_to_open(open_bgr: np.ndarray, wink_bgr: np.ndarray) -> tuple[np.ndarray, float]:
    """Sub-pixel align wink_bgr to open_bgr while masking out the central eye/mouth band."""
    h, w = open_bgr.shape[:2]
    open_gray = cv2.cvtColor(open_bgr, cv2.COLOR_BGR2GRAY)
    wink_gray = cv2.cvtColor(wink_bgr, cv2.COLOR_BGR2GRAY)

    mask = np.ones((h, w), dtype=np.uint8) * 255
    mask[int(h * 0.34) : int(h * 0.65), int(w * 0.28) : int(w * 0.72)] = 0

    warp_matrix = np.eye(2, 3, dtype=np.float32)
    criteria = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 150, 1e-6)
    try:
        _, warp_matrix = cv2.findTransformECC(
            open_gray,
            wink_gray,
            warp_matrix,
            cv2.MOTION_AFFINE,
            criteria,
            inputMask=mask,
            gaussFiltSize=5,
        )
        warped = cv2.warpAffine(
            wink_bgr,
            warp_matrix,
            (w, h),
            flags=cv2.INTER_LANCZOS4 + cv2.WARP_INVERSE_MAP,
            borderMode=cv2.BORDER_CONSTANT,
            borderValue=(0, 0, 0),
        )
    except cv2.error:
        warped = wink_bgr.copy()

    outside = mask > 0
    mae_outside = float(
        np.mean(np.abs(open_bgr.astype(np.float32) - warped.astype(np.float32))[outside])
    )
    return warped, mae_outside


def composite_localized_wink(
    open_bgr: np.ndarray, warped_wink_bgr: np.ndarray
) -> tuple[np.ndarray, tuple[float, float]]:
    """Blend only the changed eye/smile expression area from warped_wink onto open_bgr."""
    h, w = open_bgr.shape[:2]
    diff = np.abs(open_bgr.astype(np.float32) - warped_wink_bgr.astype(np.float32))
    diff_mag = np.max(diff, axis=2)

    roi = np.zeros((h, w), dtype=np.float32)
    roi[int(h * 0.35) : int(h * 0.66), int(w * 0.29) : int(w * 0.71)] = 1.0
    roi = cv2.GaussianBlur(roi, (0, 0), sigmaX=14, sigmaY=14)

    eye_band = diff_mag.copy()
    eye_band[: int(h * 0.35), :] = 0
    eye_band[int(h * 0.54) :, :] = 0
    eye_band[:, : int(w * 0.28)] = 0
    eye_band[:, int(w * 0.72) :] = 0
    eye_heat = cv2.GaussianBlur(eye_band, (0, 0), sigmaX=14, sigmaY=14)
    cy, cx = np.unravel_index(np.argmax(eye_heat), eye_heat.shape)
    eye_anchor = (float(cx / w), float(cy / h))

    raw_mask = np.clip((diff_mag - 10.0) / 36.0, 0.0, 1.0) * roi
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (23, 23))
    dilated = cv2.dilate(raw_mask, kernel)
    blend_mask = cv2.GaussianBlur(dilated, (0, 0), sigmaX=14, sigmaY=14)
    blend_mask = np.clip(blend_mask * 1.15, 0.0, 1.0) * roi

    m3 = blend_mask[:, :, None]
    composited = (
        open_bgr.astype(np.float32) * (1.0 - m3) + warped_wink_bgr.astype(np.float32) * m3
    )
    return np.clip(composited, 0, 255).astype(np.uint8), eye_anchor


def detect_hairpin_anchor(open_bgr: np.ndarray) -> tuple[float, float]:
    """Locate the star hairpin center in the upper-right hair zone."""
    h, w = open_bgr.shape[:2]
    b, g, r = cv2.split(open_bgr.astype(np.float32))
    # Star hairpin has strong cyan/blue-white glow
    score = (b * 0.55 + g * 0.45) - r * 0.15
    roi = np.zeros_like(score)
    roi[int(h * 0.18) : int(h * 0.42), int(w * 0.56) : int(w * 0.80)] = 1.0
    score = cv2.GaussianBlur(score * roi, (0, 0), sigmaX=12, sigmaY=12)
    cy, cx = np.unravel_index(np.argmax(score), score.shape)
    if score[cy, cx] < 20.0:
        return (0.675, 0.305)
    return (float(cx / w), float(cy / h))


def build_foreground_alpha(bgr: np.ndarray) -> np.ndarray:
    """Create clean RGBA image removing #000000 background (including hair-loop holes) and feathering edges."""
    h, w = bgr.shape[:2]
    max_ch = np.max(bgr, axis=2)

    collar_protect = np.zeros((h, w), dtype=bool)
    collar_protect[int(h * 0.68) :, int(w * 0.34) : int(w * 0.66)] = True

    dark = (max_ch < 15).astype(np.uint8)
    _, labels = cv2.connectedComponents(dark, connectivity=8)
    border_labels = set()
    border_labels.update(labels[0, :].tolist())
    border_labels.update(labels[-1, :].tolist())
    border_labels.update(labels[:, 0].tolist())
    border_labels.update(labels[:, -1].tolist())
    border_labels.discard(0)

    outer_bg = np.isin(labels, list(border_labels)) | ((max_ch < 12) & (~collar_protect))

    fg_mask = (~outer_bg).astype(np.uint8)
    dist = cv2.distanceTransform(fg_mask, cv2.DIST_L2, 5)
    alpha = np.clip(dist / 2.2, 0.0, 1.0)

    soft_luma = np.clip((max_ch.astype(np.float32) - 4.0) / 16.0, 0.0, 1.0)
    alpha = np.where(outer_bg, 0.0, np.where(dist < 6.0, np.minimum(alpha, soft_luma + 0.3), alpha))

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    yn = yy / (h - 1)
    xn = xx / (w - 1)

    bottom_fade = np.clip((0.995 - yn) / 0.14, 0.0, 1.0) ** 1.4
    left_fade = np.clip(xn / 0.045, 0.0, 1.0)
    right_fade = np.clip((1.0 - xn) / 0.045, 0.0, 1.0)
    top_fade = np.clip(yn / 0.02, 0.0, 1.0)

    edge_fade = bottom_fade * left_fade * right_fade * top_fade
    alpha_u8 = np.clip(alpha * edge_fade * 255.0, 0, 255).astype(np.uint8)

    rgba = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGBA)
    rgba[:, :, 3] = alpha_u8
    return rgba


def build_companion_watermark(rgba: np.ndarray) -> np.ndarray:
    """Create extra-soft corner-feathered variant so text near left/top stays 100% legible."""
    h, w = rgba.shape[:2]
    out = rgba.copy()
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    xn = xx / (w - 1)
    yn = yy / (h - 1)

    # Extra gentle left/top fade + subtle bottom fade for bottom-right corner integration
    left_soft = np.clip((xn - 0.02) / 0.24, 0.0, 1.0) ** 1.3
    top_soft = np.clip((yn - 0.02) / 0.16, 0.0, 1.0) ** 1.2
    alpha_f = (out[:, :, 3].astype(np.float32) / 255.0) * left_soft * top_soft
    out[:, :, 3] = np.clip(alpha_f * 255.0, 0, 255).astype(np.uint8)
    return out


def extract_silver_lineart(open_bgr: np.ndarray, alpha_u8: np.ndarray) -> np.ndarray:
    """Compute fine monochromatic alabaster/silver-ink genga lineart (dark-room taste)."""
    gray = cv2.cvtColor(open_bgr, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0

    g1 = cv2.GaussianBlur(gray, (0, 0), sigmaX=0.75)
    g2 = cv2.GaussianBlur(gray, (0, 0), sigmaX=2.0)
    dog = np.maximum(g2 - g1, 0.0)
    spec = np.maximum(g1 - g2, 0.0)

    edges = cv2.Canny(
        cv2.GaussianBlur(cv2.cvtColor(open_bgr, cv2.COLOR_BGR2GRAY), (3, 3), 0.65), 38, 115
    )
    edges_f = cv2.GaussianBlur(edges.astype(np.float32) / 255.0, (3, 3), 0.55)

    intensity = np.clip(dog * 7.2 + spec * 2.5 + edges_f * 0.78, 0.0, 1.0)
    intensity = np.where(intensity < 0.09, 0.0, (intensity - 0.09) / 0.91)
    intensity = np.clip(intensity ** 0.9, 0.0, 1.0)

    fg = cv2.GaussianBlur(alpha_u8.astype(np.float32) / 255.0, (5, 5), 1.0)
    intensity *= fg

    # Warm alabaster-silver #eceef2 (no neon purple/pink)
    h, w = gray.shape
    lineart_rgba = np.zeros((h, w, 4), dtype=np.uint8)
    lineart_rgba[:, :, 0] = 238
    lineart_rgba[:, :, 1] = 238
    lineart_rgba[:, :, 2] = 235
    lineart_rgba[:, :, 3] = np.clip(intensity * 235.0, 0, 255).astype(np.uint8)
    return lineart_rgba


def trace_skeleton_strokes(skel: np.ndarray) -> list[np.ndarray]:
    """Trace 8-connected skeleton pixels into clean open/closed polyline strokes."""
    h, w = skel.shape
    visited = np.zeros_like(skel, dtype=bool)
    ys, xs = np.where(skel > 0)
    pts_set = set(zip(ys.tolist(), xs.tolist()))

    neighbors_offset = [
        (-1, 0), (1, 0), (0, -1), (0, 1),
        (-1, -1), (-1, 1), (1, -1), (1, 1),
    ]

    def get_unvisited_neighbors(y: int, x: int) -> list[tuple[int, int]]:
        res = []
        for dy, dx in neighbors_offset:
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and skel[ny, nx] > 0 and not visited[ny, nx]:
                res.append((ny, nx))
        return res

    def degree(y: int, x: int) -> int:
        c = 0
        for dy, dx in neighbors_offset:
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and skel[ny, nx] > 0:
                c += 1
        return c

    endpoints = [(y, x) for (y, x) in pts_set if degree(y, x) == 1]
    all_starts = endpoints + sorted(pts_set)

    raw_paths = []
    for sy, sx in all_starts:
        if visited[sy, sx]:
            continue
        path = [(sx, sy)]
        visited[sy, sx] = True
        cy, cx = sy, sx
        prev_dir = None

        while True:
            nbs = get_unvisited_neighbors(cy, cx)
            if not nbs:
                break
            if prev_dir is not None and len(nbs) > 1:
                best_nb = max(
                    nbs,
                    key=lambda p: (p[0] - cy) * prev_dir[0] + (p[1] - cx) * prev_dir[1],
                )
            else:
                best_nb = nbs[0]
            ny, nx = best_nb
            prev_dir = (ny - cy, nx - cx)
            visited[ny, nx] = True
            path.append((nx, ny))
            cy, cx = ny, nx

        if len(path) >= 12:
            raw_paths.append(np.array(path, dtype=np.float32))

    return raw_paths


def build_meteor_spline(
    eye_anchor: tuple[float, float], hairpin_anchor: tuple[float, float]
) -> list[list[float]]:
    """Build a sweeping cubic B-spline trajectory across cat ears, face, eyes, hair, landing at hairpin."""
    waypoints = np.array(
        [
            [-0.14, 0.14],
            [0.24, 0.12],
            [0.33, 0.14],  # Left cat ear
            [0.50, 0.15],  # Crown
            [0.67, 0.13],  # Right cat ear
            [0.68, 0.39],
            [0.62, 0.56],  # Right cheek/jaw
            [0.50, 0.65],  # Chin
            [0.36, 0.54],  # Left cheek
            [0.38, 0.44],  # Left eye
            [eye_anchor[0], eye_anchor[1]],  # Right eye
            [0.77, 0.67],  # Right flowing hair
            [0.52, 0.80],  # Collar
            [0.24, 0.70],  # Left flowing hair
            [0.35, 0.34],
            [hairpin_anchor[0], hairpin_anchor[1]],  # Final landing on star hairpin
        ],
        dtype=np.float64,
    )
    tck, _ = splprep([waypoints[:, 0], waypoints[:, 1]], s=0.002, k=3)
    u_fine = np.linspace(0.0, 1.0, 180)
    xs, ys = splev(u_fine, tck)
    return [[round(float(x), 4), round(float(y), 4)] for x, y in zip(xs, ys)]


def extract_ordered_contours(
    open_bgr: np.ndarray,
    alpha_u8: np.ndarray,
    meteor_path: list[list[float]],
) -> dict:
    """Extract top strokes and bind each stroke's trigger timing & orientation to meteor_path."""
    h, w = open_bgr.shape[:2]
    gray = cv2.cvtColor(open_bgr, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray, (3, 3), 0.75)

    edges_strong = cv2.Canny(blurred, 46, 128)
    edges_face = cv2.Canny(blurred, 26, 75)
    face_roi = np.zeros_like(gray, dtype=bool)
    face_roi[int(h * 0.08) : int(h * 0.72), int(w * 0.20) : int(w * 0.80)] = True

    combined = np.where(face_roi, np.maximum(edges_strong, edges_face), edges_strong)
    combined = np.where(alpha_u8 > 25, combined, 0)

    skel = skeletonize(combined > 0).astype(np.uint8)
    raw_paths = trace_skeleton_strokes(skel)

    m_arr = np.array(meteor_path, dtype=np.float32)
    n_m = len(m_arr)

    strokes = []
    for path in raw_paths:
        diffs = np.diff(path, axis=0)
        arc_len = float(np.sum(np.hypot(diffs[:, 0], diffs[:, 1])))
        if arc_len < 19.0:
            continue

        poly = cv2.approxPolyDP(path.reshape(-1, 1, 2), epsilon=1.6, closed=False).reshape(-1, 2)
        if len(poly) < 2:
            continue

        norm_pts = poly.copy()
        norm_pts[:, 0] /= float(w)
        norm_pts[:, 1] /= float(h)

        cx = float(np.mean(norm_pts[:, 0]))
        cy = float(np.mean(norm_pts[:, 1]))

        in_eye_box = (0.33 <= cx <= 0.67) and (0.37 <= cy <= 0.53)
        in_mouth_nose = (0.42 <= cx <= 0.58) and (0.53 < cy <= 0.64)
        in_cat_ears = (0.20 <= cx <= 0.80) and (0.06 <= cy <= 0.25)
        in_star_hairpin = (0.56 <= cx <= 0.80) and (0.18 <= cy <= 0.40)

        if in_eye_box or in_mouth_nose:
            tier = 1
        elif in_cat_ears or in_star_hairpin or (0.32 <= cx <= 0.68 and 0.46 <= cy <= 0.68):
            tier = 0
        else:
            tier = 2

        priority_bonus = 1.85 if tier == 1 else (1.45 if tier == 0 else 1.0)
        score = arc_len * priority_bonus

        strokes.append(
            {
                "tier": tier,
                "score": score,
                "norm_pts": norm_pts,
            }
        )

    strokes.sort(key=lambda s: s["score"], reverse=True)
    strokes = strokes[:320]

    final_strokes = []
    for s in strokes:
        pts = s["norm_pts"]
        # Find nearest meteor sample to stroke midpoint
        mid = pts[len(pts) // 2]
        dists = np.hypot(m_arr[:, 0] - mid[0], m_arr[:, 1] - mid[1])
        best_idx = int(np.argmin(dists))
        m_pt = m_arr[best_idx]

        # Orient stroke so it draws outward from the endpoint closest to the meteor
        d_start = float(np.hypot(pts[0, 0] - m_pt[0], pts[0, 1] - m_pt[1]))
        d_end = float(np.hypot(pts[-1, 0] - m_pt[0], pts[-1, 1] - m_pt[1]))
        if d_end < d_start:
            pts = pts[::-1]

        trigger = 0.03 + 0.90 * (best_idx / max(1, n_m - 1))
        final_strokes.append(
            {
                "tier": s["tier"],
                "trigger": round(float(trigger), 4),
                "points": [[round(float(x), 4), round(float(y), 4)] for x, y in pts],
            }
        )

    final_strokes.sort(key=lambda s: s["trigger"])
    counts = {t: sum(1 for s in final_strokes if s["tier"] == t) for t in (0, 1, 2)}
    return {
        "width": w,
        "height": h,
        "counts": counts,
        "strokes": final_strokes,
    }


def synthesize_boot_wav(out_path: Path) -> None:
    """Synthesize a quiet, refined gallery-grade WAV soundscape (6.6s, 44.1kHz stereo)."""
    sr = 44100
    dur = 6.6
    n = int(sr * dur)
    t = np.linspace(0.0, dur, n, endpoint=False, dtype=np.float64)

    left = np.zeros(n, dtype=np.float64)
    right = np.zeros(n, dtype=np.float64)

    def add_tone(t0: float, freq: float, length: float, amp: float, pan: float = 0.0, shimmer: bool = False):
        i0 = int(t0 * sr)
        i1 = min(n, i0 + int(length * sr))
        if i0 >= n or i1 <= i0:
            return
        lt = t[i0:i1] - t0
        env = (1.0 - np.exp(-lt / 0.018)) * np.exp(-lt / (length * 0.34))
        sig = np.sin(2.0 * np.pi * freq * lt) * 0.78 + np.sin(2.0 * np.pi * freq * 2.0 * lt) * 0.16
        if shimmer:
            sig += np.sin(2.0 * np.pi * freq * 3.0 * lt) * 0.06 * np.exp(-lt / 0.18)
        sig *= env * amp
        gl = np.cos((pan + 1.0) * np.pi * 0.25)
        gr = np.sin((pan + 1.0) * np.pi * 0.25)
        left[i0:i1] += sig * gl
        right[i0:i1] += sig * gr

    # Subtle airy silk whoosh during meteor trajectory (0.15s - 2.65s)
    rng = np.random.default_rng(77)
    noise = rng.normal(0.0, 1.0, n)
    # Smooth lowpass + bandpass shape via simple moving averages
    k_fast = np.ones(28) / 28.0
    k_slow = np.ones(180) / 180.0
    air = np.convolve(noise, k_fast, mode="same") - np.convolve(noise, k_slow, mode="same")
    air_env = np.exp(-((t - 1.35) ** 2) / (2.0 * 0.65 ** 2)) * 0.085
    left += air * air_env
    right += np.roll(air, 140) * air_env

    # Delicate sparse glass-piano notes tracking the meteor
    for t0, f, pan in [
        (0.20, 523.25, -0.45),
        (0.75, 659.25, -0.15),
        (1.30, 783.99, 0.22),
        (1.90, 987.77, -0.18),
        (2.55, 1174.66, 0.25),
    ]:
        add_tone(t0, f, 1.4, 0.075, pan=pan, shimmer=True)

    # Catgirl reveal warm muted chord (2.75s)
    for f, pan, amp in [(220.0, 0.0, 0.09), (329.63, -0.25, 0.07), (493.88, 0.25, 0.065), (659.25, 0.0, 0.05)]:
        add_tone(2.75, f, 2.4, amp, pan=pan)

    # Crisp delicate wink bell chime (3.80s)
    add_tone(3.80, 1318.51, 1.3, 0.10, pan=0.22, shimmer=True)
    add_tone(3.83, 1975.53, 1.1, 0.055, pan=0.30, shimmer=False)

    # Serene fading harmonic resolve as curtain dissolves into Antigravity (4.70s)
    for f, pan, amp in [(220.0, 0.0, 0.065), (440.0, -0.2, 0.05), (554.37, 0.2, 0.045)]:
        add_tone(4.70, f, 1.85, amp, pan=pan)

    stereo = np.stack([left, right], axis=1)
    peak = float(np.max(np.abs(stereo)))
    if peak > 0.0:
        stereo = stereo / max(peak, 1.0) * 0.55

    pcm = np.clip(stereo * 32767.0, -32767, 32767).astype(np.int16)
    with wave.open(str(out_path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def render_debug_alignment(open_bgr: np.ndarray, wink_aligned: np.ndarray, out_path: Path) -> None:
    diff = np.abs(open_bgr.astype(np.int16) - wink_aligned.astype(np.int16)).astype(np.uint8)
    diff_vis = cv2.applyColorMap(
        np.clip(np.max(diff, axis=2) * 3, 0, 255).astype(np.uint8), cv2.COLORMAP_INFERNO
    )
    panel = np.hstack(
        [
            cv2.resize(open_bgr, (512, 512)),
            cv2.resize(wink_aligned, (512, 512)),
            cv2.resize(diff_vis, (512, 512)),
        ]
    )
    cv2.putText(panel, "CAT OPEN", (18, 36), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (255, 255, 255), 2)
    cv2.putText(panel, "CAT WINK ALIGNED", (530, 36), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (255, 255, 255), 2)
    cv2.putText(panel, "DIFF HEATMAP (x3)", (1042, 36), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (255, 255, 255), 2)
    cv2.imwrite(str(out_path), panel)


def render_debug_contours(
    contours_data: dict,
    meteor_path: list[list[float]],
    eye_anchor: tuple[float, float],
    hairpin_anchor: tuple[float, float],
    out_path: Path,
) -> None:
    canvas = np.zeros((SIZE, SIZE, 3), dtype=np.uint8)
    for s in contours_data["strokes"]:
        pts = np.array([[int(x * SIZE), int(y * SIZE)] for x, y in s["points"]], dtype=np.int32)
        t = s["trigger"]
        col = (int(220 - t * 60), int(220 - t * 30), int(235))
        cv2.polylines(canvas, [pts], False, col, 1, cv2.LINE_AA)

    m_pts = np.array([[int(x * SIZE), int(y * SIZE)] for x, y in meteor_path], dtype=np.int32)
    cv2.polylines(canvas, [m_pts], False, (252, 211, 125), 2, cv2.LINE_AA)

    ex, ey = int(eye_anchor[0] * SIZE), int(eye_anchor[1] * SIZE)
    hx, hy = int(hairpin_anchor[0] * SIZE), int(hairpin_anchor[1] * SIZE)
    cv2.drawMarker(canvas, (ex, ey), (0, 255, 140), cv2.MARKER_STAR, 26, 2, cv2.LINE_AA)
    cv2.drawMarker(canvas, (hx, hy), (255, 220, 80), cv2.MARKER_DIAMOND, 26, 2, cv2.LINE_AA)
    cv2.imwrite(str(out_path), canvas)


def rgba_to_data_url(rgba: np.ndarray, target_size: int = BUNDLE_SIZE) -> str:
    pil_img = Image.fromarray(rgba, mode="RGBA")
    if target_size and pil_img.size != (target_size, target_size):
        pil_img = pil_img.resize((target_size, target_size), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    pil_img.save(buf, format="PNG", optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{b64}"


def main() -> None:
    raw_open_path = ASSETS_DIR / "raw_cat_open.png"
    raw_wink_path = ASSETS_DIR / "raw_cat_wink.png"

    open_bgr = load_and_standardize(raw_open_path, SIZE)
    wink_bgr = load_and_standardize(raw_wink_path, SIZE)

    warped_wink, mae_outside = align_wink_to_open(open_bgr, wink_bgr)
    wink_aligned, eye_anchor = composite_localized_wink(open_bgr, warped_wink)
    hairpin_anchor = detect_hairpin_anchor(open_bgr)

    print(f"Alignment MAE outside expression box: {mae_outside:.3f}")
    print(f"Detected eyeAnchor: ({eye_anchor[0]:.4f}, {eye_anchor[1]:.4f})")
    print(f"Detected hairpinAnchor: ({hairpin_anchor[0]:.4f}, {hairpin_anchor[1]:.4f})")

    cv2.imwrite(str(ASSETS_DIR / "gemini_cat_open.png"), open_bgr)
    cv2.imwrite(str(ASSETS_DIR / "gemini_cat_wink_aligned.png"), wink_aligned)
    render_debug_alignment(open_bgr, wink_aligned, ASSETS_DIR / "debug_alignment.png")

    open_rgba = build_foreground_alpha(open_bgr)
    wink_rgba = cv2.cvtColor(wink_aligned, cv2.COLOR_BGR2RGBA)
    wink_rgba[:, :, 3] = open_rgba[:, :, 3]

    bg_open_rgba = build_companion_watermark(open_rgba)
    bg_wink_rgba = build_companion_watermark(wink_rgba)

    Image.fromarray(open_rgba, mode="RGBA").save(ASSETS_DIR / "gemini_cat_open_rgba.png", optimize=True)
    Image.fromarray(wink_rgba, mode="RGBA").save(ASSETS_DIR / "gemini_cat_wink_rgba.png", optimize=True)
    Image.fromarray(bg_open_rgba, mode="RGBA").save(ASSETS_DIR / "gemini_cat_bg_open.png", optimize=True)
    Image.fromarray(bg_wink_rgba, mode="RGBA").save(ASSETS_DIR / "gemini_cat_bg_wink.png", optimize=True)

    lineart_rgba = extract_silver_lineart(open_bgr, open_rgba[:, :, 3])
    Image.fromarray(lineart_rgba, mode="RGBA").save(ASSETS_DIR / "gemini_cat_lineart.png", optimize=True)

    meteor_path = build_meteor_spline(eye_anchor, hairpin_anchor)
    contours_data = extract_ordered_contours(open_bgr, open_rgba[:, :, 3], meteor_path)
    contours_data["meteorPath"] = meteor_path
    contours_data["eyeAnchor"] = [round(eye_anchor[0], 4), round(eye_anchor[1], 4)]
    contours_data["hairpinAnchor"] = [round(hairpin_anchor[0], 4), round(hairpin_anchor[1], 4)]
    print("Extracted strokes by tier:", contours_data["counts"])

    with open(ASSETS_DIR / "contours.json", "w", encoding="utf-8") as f:
        json.dump(contours_data, f, separators=(",", ":"))

    render_debug_contours(
        contours_data, meteor_path, eye_anchor, hairpin_anchor, ASSETS_DIR / "debug_contours.png"
    )

    synthesize_boot_wav(ASSETS_DIR / "boot_sfx.wav")
    print("Synthesized WAV:", ASSETS_DIR / "boot_sfx.wav")

    bundle_obj = {
        "openUrl": rgba_to_data_url(open_rgba, BUNDLE_SIZE),
        "winkUrl": rgba_to_data_url(wink_rgba, BUNDLE_SIZE),
        "bgOpenUrl": rgba_to_data_url(bg_open_rgba, BUNDLE_SIZE),
        "lineartUrl": rgba_to_data_url(lineart_rgba, BUNDLE_SIZE),
        "contours": contours_data["strokes"],
        "meteorPath": meteor_path,
        "eyeAnchor": contours_data["eyeAnchor"],
        "hairpinAnchor": contours_data["hairpinAnchor"],
    }
    bundle_path = ROOT_DIR / "assets_bundle.js"
    with open(bundle_path, "w", encoding="utf-8") as f:
        f.write("window.ANTIGRAVITY_ASSETS = ")
        json.dump(bundle_obj, f, separators=(",", ":"))
        f.write(";\n")

    print(f"Bundle written: {bundle_path} ({bundle_path.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
