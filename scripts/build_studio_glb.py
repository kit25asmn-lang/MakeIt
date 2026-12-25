"""
Generates a high-resolution, anatomically sculpted studio fashion mannequin +
draped Oversized 280 GSM T-Shirt + draped Heavyweight 440 GSM Hoodie as a
clean binary glTF 2.0 (.glb) asset at public/models/makeit-studio-mannequin.glb.

Architecture:
- Smooth polynomial-blended Signed Distance Fields (SDF) eliminate blocky
  primitive joints (shoulders, armpits, hips, crotch, wrists, hands, sneakers).
- Vectorized Surface Nets isosurface extraction + volume-preserving Taubin
  smoothing produces organic atelier-grade geometry with genuine cloth thickness
  at sleeve openings, neckline, and hem.
- Analytical SDF gradient check guarantees 100% outward-facing triangle winding.
- Garment-pattern UV projection (Front/Back panels split cleanly at the side
  seam) guarantees zero back-center UV seam and uniform 280 GSM cotton tiling.

Run:
    backend\\.venv\\Scripts\\python.exe scripts\\build_studio_glb.py
"""

from __future__ import annotations

import json
import math
import struct
import time
from pathlib import Path
from typing import Callable, Dict, List, Tuple

import numpy as np
from scipy import sparse

PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUT_GLB = PROJECT_ROOT / "public" / "models" / "makeit-studio-mannequin.glb"


# ================= Vectorized SDF Primitives & Smooth Ops =================

def smin(a: np.ndarray, b: np.ndarray, k: float) -> np.ndarray:
    """Polynomial smooth union (C1 smooth blend with radius k)."""
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1.0 - h) + a * h - k * h * (1.0 - h)


def smax(a: np.ndarray, b: np.ndarray, k: float) -> np.ndarray:
    """Polynomial smooth intersection / rounded bevel cut."""
    return -smin(-a, -b, k)


def sd_ellipsoid(
    x: np.ndarray,
    y: np.ndarray,
    z: np.ndarray,
    cx: float,
    cy: float,
    cz: float,
    rx: float,
    ry: float,
    rz: float,
) -> np.ndarray:
    px = (x - cx) / rx
    py = (y - cy) / ry
    pz = (z - cz) / rz
    k0 = np.sqrt(px * px + py * py + pz * pz + 1e-12)
    px2 = (x - cx) / (rx * rx)
    py2 = (y - cy) / (ry * ry)
    pz2 = (z - cz) / (rz * rz)
    k1 = np.sqrt(px2 * px2 + py2 * py2 + pz2 * pz2 + 1e-12)
    return k0 * (k0 - 1.0) / k1


def sd_tapered_capsule(
    x: np.ndarray,
    y: np.ndarray,
    z: np.ndarray,
    a: Tuple[float, float, float],
    b: Tuple[float, float, float],
    ra: float,
    rb: float,
    squash_z: float = 1.0,
) -> np.ndarray:
    """Smooth tapered capsule segment from point a (radius ra) to b (radius rb)."""
    ax, ay, az = a
    bx, by, bz = b
    abx, aby, abz = bx - ax, by - ay, bz - az
    ab2 = abx * abx + aby * aby + abz * abz + 1e-12
    pax, pay, paz = x - ax, y - ay, z - az
    t = np.clip((pax * abx + pay * aby + paz * abz) / ab2, 0.0, 1.0)
    dx = pax - abx * t
    dy = pay - aby * t
    dz = (paz - abz * t) / squash_z
    r = ra + (rb - ra) * t
    return np.sqrt(dx * dx + dy * dy + dz * dz + 1e-12) - r


def sd_loft_y(
    x: np.ndarray,
    y: np.ndarray,
    z: np.ndarray,
    y_knots: np.ndarray,
    rx_knots: np.ndarray,
    rz_knots: np.ndarray,
    cz_knots: np.ndarray | None = None,
    cx_knots: np.ndarray | None = None,
    super_p: float = 2.2,
    y_pad: float = 0.01,
) -> np.ndarray:
    """
    Smooth super-elliptical vertical loft SDF bounded smoothly between
    y_knots[0] and y_knots[-1]. super_p > 2 flattens chest/back gently like
    real anatomy and boxy heavyweight streetwear instead of a round cylinder.
    """
    yc = np.clip(y, y_knots[0], y_knots[-1])
    rx = np.interp(yc, y_knots, rx_knots)
    rz = np.interp(yc, y_knots, rz_knots)
    cx = np.interp(yc, y_knots, cx_knots) if cx_knots is not None else 0.0
    cz = np.interp(yc, y_knots, cz_knots) if cz_knots is not None else 0.0

    px = np.abs(x - cx) / np.maximum(rx, 1e-4)
    pz = np.abs(z - cz) / np.maximum(rz, 1e-4)
    rad = np.power(np.power(px, super_p) + np.power(pz, super_p) + 1e-12, 1.0 / super_p)
    scale = np.minimum(rx, rz)
    d_radial = (rad - 1.0) * scale

    d_top = y - y_knots[-1]
    d_bot = y_knots[0] - y
    d_y = np.maximum(d_top, d_bot)
    return smax(d_radial, d_y, y_pad)


# ================= Vectorized Surface Nets + Taubin Smoothing =================

def surface_nets_extract(
    sdf_fn: Callable[[np.ndarray, np.ndarray, np.ndarray], np.ndarray],
    bounds: Tuple[Tuple[float, float], Tuple[float, float], Tuple[float, float]],
    voxel_size: float,
    smooth_iters: int = 10,
    seam_split_z: bool = True,
    uv_scale: float = 3.8,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """
    Extracts an organic, watertight triangulated mesh from an SDF using
    vectorized Surface Nets, applies volume-preserving Taubin smoothing,
    verifies outward triangle winding against the analytical SDF gradient,
    and outputs (positions, normals, uvs, indices).
    """
    (x0, x1), (y0, y1), (z0, z1) = bounds
    nx = int(math.ceil((x1 - x0) / voxel_size)) + 3
    ny = int(math.ceil((y1 - y0) / voxel_size)) + 3
    nz = int(math.ceil((z1 - z0) / voxel_size)) + 3

    xs = np.linspace(x0 - voxel_size, x1 + voxel_size, nx, dtype=np.float32)
    ys = np.linspace(y0 - voxel_size, y1 + voxel_size, ny, dtype=np.float32)
    zs = np.linspace(z0 - voxel_size, z1 + voxel_size, nz, dtype=np.float32)

    dx = float(xs[1] - xs[0])
    dy = float(ys[1] - ys[0])
    dz = float(zs[1] - zs[0])

    # Evaluate SDF in Y-slabs to keep memory crisp and cache-friendly
    grid = np.empty((nx, ny, nz), dtype=np.float32)
    X2, Z2 = np.meshgrid(xs, zs, indexing="ij")
    for j in range(ny):
        Y2 = np.full_like(X2, ys[j])
        grid[:, j, :] = sdf_fn(X2, Y2, Z2).astype(np.float32)

    inside = grid < 0.0

    # Identify active cells (cubes whose 8 corners straddle the 0-isosurface)
    c000 = inside[:-1, :-1, :-1]
    c100 = inside[1:, :-1, :-1]
    c010 = inside[:-1, 1:, :-1]
    c110 = inside[1:, 1:, :-1]
    c001 = inside[:-1, :-1, 1:]
    c101 = inside[1:, :-1, 1:]
    c011 = inside[:-1, 1:, 1:]
    c111 = inside[1:, 1:, 1:]

    corner_sum = (
        c000.astype(np.uint8)
        + c100.astype(np.uint8)
        + c010.astype(np.uint8)
        + c110.astype(np.uint8)
        + c001.astype(np.uint8)
        + c101.astype(np.uint8)
        + c011.astype(np.uint8)
        + c111.astype(np.uint8)
    )
    active_mask = (corner_sum > 0) & (corner_sum < 8)
    ai, aj, ak = np.nonzero(active_mask)
    num_verts = len(ai)
    if num_verts == 0:
        raise RuntimeError("SDF surface extraction produced 0 vertices.")

    cell_to_vid = np.full(active_mask.shape, -1, dtype=np.int32)
    cell_to_vid[ai, aj, ak] = np.arange(num_verts, dtype=np.int32)

    # Compute exact Surface Nets vertex placement by averaging edge zero-crossings
    edges = [
        ((0, 0, 0), (1, 0, 0)),
        ((0, 1, 0), (1, 1, 0)),
        ((0, 0, 1), (1, 0, 1)),
        ((0, 1, 1), (1, 1, 1)),
        ((0, 0, 0), (0, 1, 0)),
        ((1, 0, 0), (1, 1, 0)),
        ((0, 0, 1), (0, 1, 1)),
        ((1, 0, 1), (1, 1, 1)),
        ((0, 0, 0), (0, 0, 1)),
        ((1, 0, 0), (1, 0, 1)),
        ((0, 1, 0), (0, 1, 1)),
        ((1, 1, 0), (1, 1, 1)),
    ]

    acc = np.zeros((num_verts, 3), dtype=np.float64)
    cnt = np.zeros(num_verts, dtype=np.float64)

    for (ox0, oy0, oz0), (ox1, oy1, oz1) in edges:
        v0 = grid[ai + ox0, aj + oy0, ak + oz0]
        v1 = grid[ai + ox1, aj + oy1, ak + oz1]
        cross = (v0 < 0.0) != (v1 < 0.0)
        if not np.any(cross):
            continue
        idx = np.nonzero(cross)[0]
        t = v0[idx] / (v0[idx] - v1[idx] + 1e-12)
        t = np.clip(t, 0.0, 1.0)
        acc[idx, 0] += ox0 + (ox1 - ox0) * t
        acc[idx, 1] += oy0 + (oy1 - oy0) * t
        acc[idx, 2] += oz0 + (oz1 - oz0) * t
        cnt[idx] += 1.0

    local_pos = acc / np.maximum(cnt[:, None], 1.0)
    verts = np.empty((num_verts, 3), dtype=np.float32)
    verts[:, 0] = xs[ai] + local_pos[:, 0] * dx
    verts[:, 1] = ys[aj] + local_pos[:, 1] * dy
    verts[:, 2] = zs[ak] + local_pos[:, 2] * dz

    # Emit one quad (2 triangles) per interior grid edge that changes sign
    quads_list = []

    # 1. X-directed interior edges: (i, j, k) -> (i+1, j, k) for j in 1..ny-2, k in 1..nz-2
    s0 = inside[:-1, 1:-1, 1:-1]
    s1 = inside[1:, 1:-1, 1:-1]
    ex, ey, ez = np.nonzero(s0 != s1)
    if len(ex) > 0:
        flip = s1[ex, ey, ez]
        ey1 = ey + 1
        ez1 = ez + 1
        q0 = cell_to_vid[ex, ey1 - 1, ez1 - 1]
        q1 = cell_to_vid[ex, ey1, ez1 - 1]
        q2 = cell_to_vid[ex, ey1, ez1]
        q3 = cell_to_vid[ex, ey1 - 1, ez1]
        quad = np.stack([q0, q1, q2, q3], axis=1)
        quad[flip] = quad[flip][:, ::-1]
        quads_list.append(quad)

    # 2. Y-directed interior edges: (i, j, k) -> (i, j+1, k) for i in 1..nx-2, k in 1..nz-2
    s0 = inside[1:-1, :-1, 1:-1]
    s1 = inside[1:-1, 1:, 1:-1]
    ex, ey, ez = np.nonzero(s0 != s1)
    if len(ex) > 0:
        flip = s1[ex, ey, ez]
        ex1 = ex + 1
        ez1 = ez + 1
        q0 = cell_to_vid[ex1 - 1, ey, ez1 - 1]
        q1 = cell_to_vid[ex1 - 1, ey, ez1]
        q2 = cell_to_vid[ex1, ey, ez1]
        q3 = cell_to_vid[ex1, ey, ez1 - 1]
        quad = np.stack([q0, q1, q2, q3], axis=1)
        quad[flip] = quad[flip][:, ::-1]
        quads_list.append(quad)

    # 3. Z-directed interior edges: (i, j, k) -> (i, j, k+1) for i in 1..nx-2, j in 1..ny-2
    s0 = inside[1:-1, 1:-1, :-1]
    s1 = inside[1:-1, 1:-1, 1:]
    ex, ey, ez = np.nonzero(s0 != s1)
    if len(ex) > 0:
        flip = s1[ex, ey, ez]
        ex1 = ex + 1
        ey1 = ey + 1
        q0 = cell_to_vid[ex1 - 1, ey1 - 1, ez]
        q1 = cell_to_vid[ex1, ey1 - 1, ez]
        q2 = cell_to_vid[ex1, ey1, ez]
        q3 = cell_to_vid[ex1 - 1, ey1, ez]
        quad = np.stack([q0, q1, q2, q3], axis=1)
        quad[flip] = quad[flip][:, ::-1]
        quads_list.append(quad)

    all_quads = np.concatenate(quads_list, axis=0)
    valid_q = np.all(all_quads >= 0, axis=1)
    all_quads = all_quads[valid_q]

    # Split quads along shorter diagonal for smoother silhouette flow
    d02 = np.sum((verts[all_quads[:, 0]] - verts[all_quads[:, 2]]) ** 2, axis=1)
    d13 = np.sum((verts[all_quads[:, 1]] - verts[all_quads[:, 3]]) ** 2, axis=1)
    use_02 = d02 <= d13

    t1 = np.where(use_02[:, None], all_quads[:, [0, 1, 2]], all_quads[:, [0, 1, 3]])
    t2 = np.where(use_02[:, None], all_quads[:, [0, 2, 3]], all_quads[:, [1, 2, 3]])
    faces = np.concatenate([t1, t2], axis=0).astype(np.int32)

    # Volume-preserving Taubin smoothing (eliminates voxel stair-stepping cleanly)
    if smooth_iters > 0:
        row = np.concatenate([faces[:, 0], faces[:, 1], faces[:, 2], faces[:, 1], faces[:, 2], faces[:, 0]])
        col = np.concatenate([faces[:, 1], faces[:, 2], faces[:, 0], faces[:, 0], faces[:, 1], faces[:, 2]])
        adj = sparse.coo_matrix((np.ones(len(row), dtype=np.float32), (row, col)), shape=(num_verts, num_verts))
        adj = adj.tocsr()
        adj.data[:] = 1.0
        deg = np.asarray(adj.sum(axis=1)).ravel()
        inv_deg = np.where(deg > 0, 1.0 / deg, 0.0).astype(np.float32)
        W = sparse.diags(inv_deg) @ adj

        v64 = verts.astype(np.float64)
        lam = 0.52
        mu = -0.54
        for _ in range(smooth_iters):
            avg = W @ v64
            v64 = v64 + lam * (avg - v64)
            avg = W @ v64
            v64 = v64 + mu * (avg - v64)
        verts = v64.astype(np.float32)

    # Guarantee 100% outward-facing triangle winding via analytical SDF gradient
    v0 = verts[faces[:, 0]]
    v1 = verts[faces[:, 1]]
    v2 = verts[faces[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    centroids = (v0 + v1 + v2) / 3.0
    eps = voxel_size * 0.45
    gx = sdf_fn(centroids[:, 0] + eps, centroids[:, 1], centroids[:, 2]) - sdf_fn(
        centroids[:, 0] - eps, centroids[:, 1], centroids[:, 2]
    )
    gy = sdf_fn(centroids[:, 0], centroids[:, 1] + eps, centroids[:, 2]) - sdf_fn(
        centroids[:, 0], centroids[:, 1] - eps, centroids[:, 2]
    )
    gz = sdf_fn(centroids[:, 0], centroids[:, 1], centroids[:, 2] + eps) - sdf_fn(
        centroids[:, 0], centroids[:, 1], centroids[:, 2] - eps
    )
    dot_out = fn[:, 0] * gx + fn[:, 1] * gy + fn[:, 2] * gz
    inward = dot_out < 0.0
    if np.any(inward):
        faces[inward, 1], faces[inward, 2] = faces[inward, 2].copy(), faces[inward, 1].copy()

    # Compute smooth area-weighted vertex normals
    v0 = verts[faces[:, 0]]
    v1 = verts[faces[:, 1]]
    v2 = verts[faces[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    normals = np.zeros_like(verts, dtype=np.float64)
    np.add.at(normals, faces[:, 0], fn)
    np.add.at(normals, faces[:, 1], fn)
    np.add.at(normals, faces[:, 2], fn)
    nlen = np.linalg.norm(normals, axis=1, keepdims=True)
    normals = (normals / np.maximum(nlen, 1e-12)).astype(np.float32)

    # Seam-free Front/Back panel UV projection (split cleanly along side seam z = 0)
    if seam_split_z:
        cent_z = (verts[faces[:, 0], 2] + verts[faces[:, 1], 2] + verts[faces[:, 2], 2]) / 3.0
        front_faces = faces[cent_z >= 0.0]
        back_faces = faces[cent_z < 0.0]

        out_verts = []
        out_norms = []
        out_uvs = []
        out_faces = []
        v_offset = 0

        for sign, sub_faces in [(1.0, front_faces), (-1.0, back_faces)]:
            if len(sub_faces) == 0:
                continue
            uniq, inv = np.unique(sub_faces.ravel(), return_inverse=True)
            sv = verts[uniq]
            sn = normals[uniq]
            su = np.empty((len(uniq), 2), dtype=np.float32)
            # Planar front/back cloth coordinates + slight side wrap so side edges never stretch
            side_wrap = np.sign(sv[:, 0]) * (1.0 - np.clip(np.abs(sn[:, 2]), 0.0, 1.0)) * 0.06
            su[:, 0] = (sign * sv[:, 0] + side_wrap) * uv_scale + 0.5
            su[:, 1] = sv[:, 1] * uv_scale
            out_verts.append(sv)
            out_norms.append(sn)
            out_uvs.append(su)
            out_faces.append(inv.reshape(-1, 3).astype(np.uint32) + v_offset)
            v_offset += len(uniq)

        verts = np.concatenate(out_verts, axis=0).astype(np.float32)
        normals = np.concatenate(out_norms, axis=0).astype(np.float32)
        uvs = np.concatenate(out_uvs, axis=0).astype(np.float32)
        faces = np.concatenate(out_faces, axis=0).astype(np.uint32)
    else:
        uvs = np.empty((len(verts), 2), dtype=np.float32)
        uvs[:, 0] = (np.arctan2(verts[:, 0], verts[:, 2]) / (2.0 * np.pi) + 0.5) * uv_scale
        uvs[:, 1] = verts[:, 1] * uv_scale
        faces = faces.astype(np.uint32)

    return verts, normals, uvs, faces.ravel()


# ================= 1. Sculpted Atelier Mannequin Body SDF =================

def sdf_mannequin_body(x: np.ndarray, y: np.ndarray, z: np.ndarray) -> np.ndarray:
    # Subtle sculpted cranium + editorial minimalist jawline & chin (Bonaveri/Schlappi look)
    cranium = sd_ellipsoid(x, y, z, 0.0, 1.678, -0.008, 0.081, 0.098, 0.096)
    face_lower = sd_ellipsoid(x, y, z, 0.0, 1.608, 0.014, 0.064, 0.072, 0.074)
    chin = sd_ellipsoid(x, y, z, 0.0, 1.564, 0.044, 0.036, 0.032, 0.040)
    nose_bridge = sd_tapered_capsule(x, y, z, (0.0, 1.658, 0.074), (0.0, 1.622, 0.088), 0.011, 0.009)
    brow_bar = sd_ellipsoid(x, y, z, 0.0, 1.664, 0.064, 0.056, 0.016, 0.024)
    head = smin(cranium, face_lower, 0.028)
    head = smin(head, chin, 0.022)
    head = smin(head, brow_bar, 0.014)
    head = smin(head, nose_bridge, 0.010)
    # Subtle sculpted cheekbone hollows (gentle abstract planes)
    eye_left = sd_ellipsoid(x, y, z, -0.028, 1.646, 0.088, 0.022, 0.014, 0.022)
    eye_right = sd_ellipsoid(x, y, z, 0.028, 1.646, 0.088, 0.022, 0.014, 0.022)
    head = smax(head, -eye_left, 0.010)
    head = smax(head, -eye_right, 0.010)

    # Graceful forward-canted neck & natural sloped trapezius/collarbone base
    neck = sd_tapered_capsule(x, y, z, (0.0, 1.448, -0.015), (0.0, 1.575, 0.004), 0.053, 0.045, squash_z=1.04)
    trapezius = sd_ellipsoid(x, y, z, 0.0, 1.412, -0.008, 0.145, 0.052, 0.084)
    upper_chest = sd_ellipsoid(x, y, z, 0.0, 1.310, 0.000, 0.168, 0.125, 0.098)

    body = smin(head, neck, 0.022)
    body = smin(body, trapezius, 0.028)
    body = smin(body, upper_chest, 0.030)

    # Natural relaxed editorial streetwear arms + sculpted hands with subtle space beside hips
    for s in (-1.0, 1.0):
        deltoid = sd_tapered_capsule(
            x, y, z, (s * 0.135, 1.388, -0.008), (s * 0.198, 1.325, -0.012), 0.050, 0.045, squash_z=0.92
        )
        upper_arm = sd_tapered_capsule(
            x, y, z, (s * 0.198, 1.325, -0.012), (s * 0.242, 1.115, -0.018), 0.045, 0.038, squash_z=0.90
        )
        forearm = sd_tapered_capsule(
            x, y, z, (s * 0.242, 1.115, -0.018), (s * 0.256, 0.902, 0.024), 0.037, 0.024, squash_z=0.86
        )
        # Sculpted flattened hand: wrist -> palm -> gently cupped relaxed fingers + thumb
        palm = sd_ellipsoid(x, y, z, s * 0.254, 0.850, 0.034, 0.017, 0.043, 0.035)
        fingers = sd_tapered_capsule(
            x, y, z, (s * 0.253, 0.820, 0.036), (s * 0.244, 0.752, 0.035), 0.021, 0.013, squash_z=1.35
        )
        thumb = sd_tapered_capsule(
            x, y, z, (s * 0.244, 0.864, 0.052), (s * 0.228, 0.815, 0.070), 0.011, 0.008
        )

        arm = smin(deltoid, upper_arm, 0.025)
        arm = smin(arm, forearm, 0.022)
        hand = smin(palm, fingers, 0.016)
        hand = smin(hand, thumb, 0.010)
        arm = smin(arm, hand, 0.014)
        body = smin(body, arm, 0.024)

    return body


# ================= 2. Relaxed Streetwear Wide-Leg Trousers SDF =================

def sdf_pants(x: np.ndarray, y: np.ndarray, z: np.ndarray) -> np.ndarray:
    # Seamless tailored wide-leg trouser pelvis/hips (rises smoothly to y=1.08 well inside tee/hoodie -> ZERO gap)
    yk = np.array([0.66, 0.76, 0.86, 0.98, 1.08], dtype=np.float32)
    rxk = np.array([0.194, 0.196, 0.194, 0.184, 0.172], dtype=np.float32)
    rzk = np.array([0.120, 0.124, 0.125, 0.119, 0.112], dtype=np.float32)
    czk = np.array([0.002, -0.002, -0.003, -0.002, 0.0], dtype=np.float32)
    pelvis = sd_loft_y(x, y, z, yk, rxk, rzk, czk, super_p=2.45, y_pad=0.026)

    # Subtle natural seat contour tucked cleanly inside tee hem
    glute_l = sd_ellipsoid(x, y, z, -0.084, 0.835, -0.028, 0.092, 0.096, 0.084)
    glute_r = sd_ellipsoid(x, y, z, 0.084, 0.835, -0.028, 0.092, 0.096, 0.084)
    pelvis = smin(pelvis, smin(glute_l, glute_r, 0.065), 0.065)

    pants = pelvis
    for s in (-1.0, 1.0):
        # Clean vertical tailored wide-straight legs (zero upper-thigh bulge or hip pinch)
        thigh = sd_tapered_capsule(
            x, y, z, (s * 0.100, 0.86, 0.002), (s * 0.108, 0.49, 0.012), 0.094, 0.086, squash_z=0.96
        )
        shin = sd_tapered_capsule(
            x, y, z, (s * 0.108, 0.49, 0.012), (s * 0.118, 0.078, 0.008), 0.086, 0.078, squash_z=0.96
        )
        leg = smin(thigh, shin, 0.055)
        pants = smin(pants, leg, 0.065)

    # Subtle tailored front pleat line + gentle knee-back fold + natural ankle break above sneaker
    theta = np.arctan2(z, x)
    front_pleat = (
        np.exp(-((np.abs(x) - 0.102) / 0.022) ** 2)
        * np.clip(z * 10.0, 0.0, 1.0)
        * np.clip((0.88 - y) / 0.25, 0.0, 1.0)
        * (-0.0032)
    )
    ankle_stack = np.exp(-((y - 0.130) / 0.060) ** 2) * np.sin(y * 58.0) * 0.0038
    knee_fold = np.exp(-((y - 0.47) / 0.07) ** 2) * np.clip(-z * 8.0, 0.0, 1.0) * np.sin(y * 52.0) * 0.0036
    drape = (np.sin(theta * 5.0 + y * 4.5) * 0.0018 + ankle_stack + knee_fold + front_pleat) * np.clip(
        (0.96 - y) / 0.22, 0.0, 1.0
    )
    pants = pants + drape

    # Clean trouser cuff resting right above the sneaker collar
    pants = smax(pants, 0.066 - y, 0.006)
    return pants


# ================= 3. Sculpted Low-Top Streetwear Sneakers SDF =================

def _shoe_local(
    x: np.ndarray, y: np.ndarray, z: np.ndarray, side: float
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    cx = side * 0.122
    cz = 0.026
    ang = -side * math.radians(8.5)
    ca, sa = math.cos(ang), math.sin(ang)
    dx = x - cx
    dz = z - cz
    lx = (dx * ca - dz * sa) * side
    lz = dx * sa + dz * ca
    return lx, y, lz


def sdf_sneakers_sole(x: np.ndarray, y: np.ndarray, z: np.ndarray) -> np.ndarray:
    out = None
    for side in (-1.0, 1.0):
        lx, ly, lz = _shoe_local(x, y, z, side)
        heel = sd_ellipsoid(lx, ly, lz, 0.002, 0.016, -0.052, 0.042, 0.019, 0.056)
        forefoot = sd_ellipsoid(lx, ly, lz, 0.005, 0.015, 0.044, 0.047, 0.018, 0.074)
        toe = sd_ellipsoid(lx, ly, lz, -0.005, 0.015, 0.102, 0.035, 0.015, 0.038)
        sole = smin(smin(heel, forefoot, 0.026), toe, 0.020)
        sole = smax(sole, 0.000 - ly, 0.004)
        sole = smax(sole, ly - 0.028, 0.005)
        out = sole if out is None else np.minimum(out, sole)
    return out


def sdf_sneakers_upper(x: np.ndarray, y: np.ndarray, z: np.ndarray) -> np.ndarray:
    out = None
    for side in (-1.0, 1.0):
        lx, ly, lz = _shoe_local(x, y, z, side)
        vamp = sd_ellipsoid(lx, ly, lz, 0.002, 0.033, 0.050, 0.044, 0.029, 0.076)
        toe_cap = sd_ellipsoid(lx, ly, lz, -0.005, 0.027, 0.098, 0.033, 0.019, 0.035)
        midfoot = sd_ellipsoid(lx, ly, lz, 0.002, 0.055, -0.008, 0.043, 0.043, 0.062)
        heel_cup = sd_ellipsoid(lx, ly, lz, 0.000, 0.062, -0.054, 0.040, 0.043, 0.046)
        ankle = sd_tapered_capsule(lx, ly, lz, (0.0, 0.058, -0.022), (0.0, 0.106, -0.014), 0.041, 0.039, squash_z=1.08)
        tongue = sd_tapered_capsule(lx, ly, lz, (0.0, 0.052, 0.030), (0.0, 0.094, 0.012), 0.025, 0.021, squash_z=0.65)

        upper = smin(vamp, toe_cap, 0.018)
        upper = smin(upper, midfoot, 0.022)
        upper = smin(upper, heel_cup, 0.020)
        upper = smin(upper, ankle, 0.016)
        upper = smin(upper, tongue, 0.012)
        upper = smax(upper, 0.021 - ly, 0.004)
        out = upper if out is None else np.minimum(out, upper)
    return out


# ================= 4. Heavyweight 280 GSM Oversized Boxy T-Shirt SDF =================

def _tee_outer_sdf(x: np.ndarray, y: np.ndarray, z: np.ndarray) -> np.ndarray:
    # Sleek runway drop-shoulder 280 GSM boxy torso (graceful 25-deg trapezius-to-shoulder fall)
    yk = np.array([0.800, 0.88, 1.00, 1.14, 1.26, 1.345, 1.395, 1.442, 1.474], dtype=np.float32)
    rxk = np.array([0.224, 0.220, 0.216, 0.216, 0.218, 0.212, 0.168, 0.122, 0.090], dtype=np.float32)
    rzk = np.array([0.156, 0.153, 0.149, 0.149, 0.150, 0.136, 0.112, 0.090, 0.078], dtype=np.float32)
    czk = np.array([-0.007, -0.005, -0.003, 0.000, 0.002, -0.002, -0.006, -0.010, -0.012], dtype=np.float32)
    torso = sd_loft_y(x, y, z, yk, rxk, rzk, czk, super_p=2.55, y_pad=0.018)

    # Natural sloped drop-shoulder boxy sleeves (rounded anatomical deltoid roll, zero boxy pad corner)
    garment = torso
    for s in (-1.0, 1.0):
        shoulder_slope = sd_tapered_capsule(
            x, y, z, (s * 0.105, 1.418, -0.008), (s * 0.205, 1.342, -0.011), 0.052, 0.058, squash_z=0.92
        )
        sleeve_drop = sd_tapered_capsule(
            x, y, z, (s * 0.205, 1.342, -0.011), (s * 0.264, 1.125, -0.012), 0.060, 0.071, squash_z=0.90
        )
        gusset = sd_ellipsoid(x, y, z, s * 0.204, 1.258, -0.010, 0.046, 0.062, 0.056)
        sleeve = smin(shoulder_slope, sleeve_drop, 0.042)
        sleeve = smin(sleeve, gusset, 0.032)
        garment = smin(garment, sleeve, 0.042)

    # Organic 280 GSM cotton drapery folds (smooth across chest & upper-back embroidery zones)
    theta = np.arctan2(x, z)
    side_weight = 0.22 + 0.78 * np.clip(np.abs(x) / 0.20, 0.0, 1.0)
    hem_weight = np.clip((1.16 - y) / 0.34, 0.0, 1.0)
    emb_protect = 1.0 - 0.84 * np.exp(-((y - 1.23) / 0.15) ** 2) * np.exp(-(x / 0.15) ** 2)

    vertical_flutes = (
        np.sin(theta * 7.0 + 0.4) * 0.0046
        + np.cos(theta * 5.0 - 0.8) * 0.0034
        + np.sin(theta * 11.0 + y * 3.5) * 0.0016
    ) * (0.28 + 0.72 * hem_weight) * side_weight * emb_protect

    armpit_zone = np.exp(-((np.abs(x) - 0.205) / 0.060) ** 2) * np.exp(-((y - 1.24) / 0.10) ** 2)
    armpit_creases = np.sin(y * 40.0 - np.abs(x) * 30.0) * 0.0034 * armpit_zone

    sleeve_zone = np.clip((np.abs(x) - 0.21) / 0.05, 0.0, 1.0) * np.clip((1.30 - y) / 0.18, 0.0, 1.0)
    sleeve_folds = np.sin(np.arctan2(z, np.abs(x) - 0.25) * 5.0 + y * 8.0) * 0.0030 * sleeve_zone

    return garment + vertical_flutes + armpit_creases + sleeve_folds


def sdf_oversized_tee(x: np.ndarray, y: np.ndarray, z: np.ndarray) -> np.ndarray:
    outer = _tee_outer_sdf(x, y, z)
    # Natural boxy hem overlapping trousers cleanly by ~26 cm (slight back drop + subtle cotton wave)
    hem_y = 0.810 - 0.011 * np.clip(-z * 4.0, 0.0, 1.0) + 0.0035 * np.sin(x * 20.0)
    shell = smax(outer, hem_y - y, 0.006)

    # Clean open angled boxy sleeve cuffs + recessed dark shadow pocket around emerging forearm
    cuff_cut = np.full_like(outer, -1.0)
    sleeve_cavity = np.full_like(outer, 1.0)
    for s in (-1.0, 1.0):
        in_sleeve = np.clip((s * x - 0.195) / 0.028, 0.0, 1.0)
        c_plane = (1.124 - y - 0.09 * (s * x - 0.25)) * in_sleeve - (1.0 - in_sleeve) * 0.5
        cuff_cut = np.maximum(cuff_cut, c_plane)
        # Carve recessed sleeve opening right around the upper forearm so sleeve reads genuinely hollow
        cav = sd_tapered_capsule(
            x, y, z, (s * 0.266, 1.090, -0.010), (s * 0.252, 1.175, -0.013), 0.060, 0.052, squash_z=0.90
        )
        sleeve_cavity = np.minimum(sleeve_cavity, cav)

    # Carve clean recessed crewneck throat so neck sits organically inside the ribbed collar
    neck_cavity = sd_tapered_capsule(
        x, y, z, (0.0, 1.390, -0.010), (0.0, 1.560, 0.002), 0.066, 0.076, squash_z=1.02
    )

    shell = smax(shell, cuff_cut, 0.0055)
    shell = smax(shell, -sleeve_cavity, 0.005)
    shell = smax(shell, -neck_cavity, 0.006)
    return shell


def sdf_tee_collar(x: np.ndarray, y: np.ndarray, z: np.ndarray) -> np.ndarray:
    # Thick heavyweight 280 GSM ribbed crewneck collar curving naturally along the collarbone
    cx = x
    cz = z + 0.008
    r_horiz = np.sqrt((cx / 0.088) ** 2 + (cz / 0.080) ** 2 + 1e-12)
    radial = (r_horiz - 1.0) * 0.084
    collar_center_y = 1.460 - 0.032 * np.clip(cz / 0.082, -0.8, 1.0)
    dy = y - collar_center_y
    return np.sqrt(radial * radial + (dy * 0.64) ** 2 + 1e-12) - 0.0115


# ================= 5. Heavyweight 440 GSM Draped Hoodie SDF =================

def _hoodie_outer_sdf(x: np.ndarray, y: np.ndarray, z: np.ndarray) -> np.ndarray:
    # Graceful sloped drop-shoulder 440 GSM loopback fleece with authentic waist-hem pooling
    yk = np.array([0.876, 0.925, 0.99, 1.12, 1.25, 1.342, 1.398, 1.448, 1.480], dtype=np.float32)
    rxk = np.array([0.214, 0.242, 0.240, 0.237, 0.236, 0.224, 0.178, 0.132, 0.100], dtype=np.float32)
    rzk = np.array([0.154, 0.174, 0.170, 0.166, 0.164, 0.148, 0.122, 0.102, 0.090], dtype=np.float32)
    czk = np.array([-0.004, -0.002, 0.000, 0.002, 0.002, -0.004, -0.010, -0.016, -0.020], dtype=np.float32)
    torso = sd_loft_y(x, y, z, yk, rxk, rzk, czk, super_p=2.50, y_pad=0.018)

    # Smooth natural sloped drop-shoulder sleeves (zero square shoulder pads) with elbow & wrist blousing
    garment = torso
    for s in (-1.0, 1.0):
        drop_sh = sd_tapered_capsule(
            x, y, z, (s * 0.112, 1.422, -0.008), (s * 0.214, 1.335, -0.012), 0.056, 0.064, squash_z=0.92
        )
        upper_sl = sd_tapered_capsule(
            x, y, z, (s * 0.214, 1.335, -0.012), (s * 0.260, 1.115, -0.016), 0.066, 0.068, squash_z=0.92
        )
        lower_sl = sd_tapered_capsule(
            x, y, z, (s * 0.260, 1.115, -0.016), (s * 0.258, 0.918, 0.022), 0.068, 0.061, squash_z=0.92
        )
        wrist_puff = sd_ellipsoid(x, y, z, s * 0.260, 0.936, 0.018, 0.061, 0.038, 0.059)
        gusset = sd_ellipsoid(x, y, z, s * 0.214, 1.248, -0.010, 0.048, 0.066, 0.060)
        sleeve = smin(drop_sh, upper_sl, 0.042)
        sleeve = smin(sleeve, lower_sl, 0.036)
        sleeve = smin(sleeve, wrist_puff, 0.024)
        sleeve = smin(sleeve, gusset, 0.034)
        garment = smin(garment, sleeve, 0.042)

    # Sculpted double-layer draped hood resting organically around collarbone & upper back
    cowl_outer = sd_ellipsoid(x, y, z, 0.0, 1.494, -0.024, 0.128, 0.070, 0.122)
    hood_crown = sd_ellipsoid(x, y, z, 0.0, 1.468, -0.122, 0.144, 0.074, 0.088)
    hood_drape = sd_ellipsoid(x, y, z, 0.0, 1.392, -0.155, 0.118, 0.062, 0.056)
    hood_tip = sd_ellipsoid(x, y, z, 0.0, 1.348, -0.157, 0.064, 0.034, 0.032)
    hood = smin(cowl_outer, hood_crown, 0.035)
    hood = smin(hood, hood_drape, 0.034)
    hood = smin(hood, hood_tip, 0.024)
    hood_fold = np.sin(x * 34.0 + y * 22.0) * 0.0042 * np.clip((-z - 0.08) / 0.06, 0.0, 1.0)
    hood = hood + hood_fold
    garment = smin(garment, hood, 0.032)

    # Organic fleece drapery folds (keeping front chest & upper-back embroidery surface smooth)
    theta = np.arctan2(x, z)
    side_weight = 0.22 + 0.78 * np.clip(np.abs(x) / 0.21, 0.0, 1.0)
    blouse_zone = np.exp(-((y - 0.935) / 0.062) ** 2)
    emb_protect = 1.0 - 0.84 * np.exp(-((y - 1.21) / 0.15) ** 2) * np.exp(-(x / 0.16) ** 2)

    body_folds = (
        (np.sin(theta * 7.0 + 0.3) * 0.0046 + np.cos(theta * 5.0 - 0.7) * 0.0032) * side_weight * emb_protect
        + np.sin(theta * 9.0 + y * 15.0) * 0.0052 * blouse_zone
    )
    elbow_creases = (
        np.exp(-((y - 1.08) / 0.08) ** 2)
        * np.clip((np.abs(x) - 0.20) / 0.05, 0.0, 1.0)
        * np.sin(y * 52.0)
        * 0.0044
    )

    return garment + body_folds + elbow_creases


def sdf_heavyweight_hoodie(x: np.ndarray, y: np.ndarray, z: np.ndarray) -> np.ndarray:
    outer = _hoodie_outer_sdf(x, y, z)
    neck_cavity = sd_tapered_capsule(x, y, z, (0.0, 1.42, -0.015), (0.0, 1.60, 0.004), 0.070, 0.080, squash_z=1.06)
    hood_hollow = sd_ellipsoid(x, y, z, 0.0, 1.505, -0.065, 0.086, 0.058, 0.082)
    cavity = smin(neck_cavity, hood_hollow, 0.025)

    shell = smax(outer, -cavity, 0.008)
    shell = smax(shell, 0.882 - y, 0.006)
    wrist_cut = np.full_like(shell, -1.0)
    for s in (-1.0, 1.0):
        in_arm = np.clip((s * x - 0.200) / 0.03, 0.0, 1.0)
        wc = (0.914 - y) * in_arm - (1.0 - in_arm) * 0.5
        wrist_cut = np.maximum(wrist_cut, wc)
    shell = smax(shell, wrist_cut, 0.005)
    return shell


def sdf_hoodie_pocket(x: np.ndarray, y: np.ndarray, z: np.ndarray) -> np.ndarray:
    outer = _hoodie_outer_sdf(x, y, z)
    pouch_shell = np.maximum(outer - 0.012, -(outer + 0.008))
    v = np.clip((y - 0.912) / 0.188, 0.0, 1.0)
    half_w = 0.162 - 0.046 * v
    d_x = np.abs(x) - half_w
    d_y = np.maximum(0.912 - y, y - 1.100)
    d_front = 0.06 - z
    bounds_d = smax(smax(d_x, d_y, 0.012), d_front, 0.012)
    return smax(pouch_shell, bounds_d, 0.007)


def sdf_hoodie_rib(x: np.ndarray, y: np.ndarray, z: np.ndarray) -> np.ndarray:
    # Thick ribbed waistband hem sitting cleanly flush under the pooled fleece hem (ZERO back step)
    yk = np.array([0.816, 0.855, 0.896], dtype=np.float32)
    rxk = np.array([0.208, 0.214, 0.222], dtype=np.float32)
    rzk = np.array([0.148, 0.153, 0.159], dtype=np.float32)
    czk = np.array([-0.004, -0.004, -0.004], dtype=np.float32)
    waist_rib = sd_loft_y(x, y, z, yk, rxk, rzk, czk, super_p=2.48, y_pad=0.007)

    out = waist_rib
    for s in (-1.0, 1.0):
        cuff = sd_tapered_capsule(
            x, y, z, (s * 0.260, 0.922, 0.021), (s * 0.256, 0.868, 0.028), 0.054, 0.042, squash_z=0.92
        )
        cuff = smax(cuff, 0.868 - y, 0.004)
        cuff = smax(cuff, y - 0.922, 0.004)
        out = np.minimum(out, cuff)
    return out


# ================= Parametric Drawstrings & Aglets (Pure Smooth Tubes) =================

def build_tube_mesh(
    points: List[Tuple[float, float, float]], radius: float, radial_segs: int = 12, cap: bool = True
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    pts = np.asarray(points, dtype=np.float64)
    n = len(pts)
    tangents = np.zeros_like(pts)
    tangents[0] = pts[1] - pts[0]
    tangents[-1] = pts[-1] - pts[-2]
    for i in range(1, n - 1):
        tangents[i] = pts[i + 1] - pts[i - 1]
    tangents /= np.maximum(np.linalg.norm(tangents, axis=1, keepdims=True), 1e-12)

    ref = np.array([0.0, 0.0, 1.0])
    verts = []
    norms = []
    uvs = []
    for i in range(n):
        t = tangents[i]
        side = np.cross(ref, t)
        if np.linalg.norm(side) < 1e-4:
            side = np.array([1.0, 0.0, 0.0])
        else:
            side /= np.linalg.norm(side)
        fwd = np.cross(t, side)
        fwd /= np.linalg.norm(fwd)
        v_coord = i / max(1, n - 1)
        for j in range(radial_segs + 1):
            ang = (j / radial_segs) * 2.0 * math.pi
            nrm = side * math.cos(ang) + fwd * math.sin(ang)
            verts.append(pts[i] + nrm * radius)
            norms.append(nrm)
            uvs.append([j / radial_segs, v_coord * 4.0])

    cols = radial_segs + 1
    idx = []
    for i in range(n - 1):
        for j in range(radial_segs):
            a = i * cols + j
            b = (i + 1) * cols + j
            c = (i + 1) * cols + (j + 1)
            d = i * cols + (j + 1)
            idx.extend([a, d, b, b, d, c])

    return (
        np.asarray(verts, dtype=np.float32),
        np.asarray(norms, dtype=np.float32),
        np.asarray(uvs, dtype=np.float32),
        np.asarray(idx, dtype=np.uint32),
    )


def merge_meshes(
    parts: List[Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]]
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    vs, ns, us, idxs = [], [], [], []
    offset = 0
    for v, n, u, f in parts:
        vs.append(v)
        ns.append(n)
        us.append(u)
        idxs.append(f + offset)
        offset += len(v)
    return (
        np.concatenate(vs, axis=0),
        np.concatenate(ns, axis=0),
        np.concatenate(us, axis=0),
        np.concatenate(idxs, axis=0),
    )


def build_drawstrings_and_aglets():
    cord_parts = []
    aglet_parts = []
    for s in (-1.0, 1.0):
        # Smooth 12-sample catenary-draped braided cotton drawstring
        raw_t = np.linspace(0.0, 1.0, 12)
        pts = []
        for t in raw_t:
            px = s * (0.042 + 0.013 * math.sin(t * math.pi * 0.75))
            py = 1.452 - 0.156 * t
            pz = 0.118 + 0.062 * (1.0 - (1.0 - t) ** 2.2)
            pts.append((px, py, pz))
        cord_parts.append(build_tube_mesh(pts, 0.0046, 12))
        end_x, end_y, end_z = pts[-1]
        aglet_parts.append(
            build_tube_mesh([(end_x, end_y + 0.003, end_z), (end_x, end_y - 0.022, end_z)], 0.0056, 14)
        )
    return merge_meshes(cord_parts), merge_meshes(aglet_parts)


# ================= Minimal Spec-Compliant Binary glTF 2.0 (.glb) Writer =================

def write_glb(
    out_path: Path,
    named_meshes: Dict[str, Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]],
) -> None:
    bin_chunks: List[bytes] = []
    buffer_views = []
    accessors = []
    meshes_json = []
    nodes_json = []

    byte_offset = 0

    def append_buffer(raw: bytes, target: int) -> int:
        nonlocal byte_offset
        pad = (4 - (len(raw) % 4)) % 4
        if pad:
            raw = raw + (b"\x00" * pad)
        bv_idx = len(buffer_views)
        buffer_views.append(
            {
                "buffer": 0,
                "byteOffset": byte_offset,
                "byteLength": len(raw) - pad,
                "target": target,
            }
        )
        bin_chunks.append(raw)
        byte_offset += len(raw)
        return bv_idx

    for name, (pos, norm, uv, idx) in named_meshes.items():
        pos = np.ascontiguousarray(pos, dtype=np.float32)
        norm = np.ascontiguousarray(norm, dtype=np.float32)
        uv = np.ascontiguousarray(uv, dtype=np.float32)
        idx = np.ascontiguousarray(idx, dtype=np.uint32)

        bv_pos = append_buffer(pos.tobytes(), 34962)
        bv_norm = append_buffer(norm.tobytes(), 34962)
        bv_uv = append_buffer(uv.tobytes(), 34962)
        bv_idx = append_buffer(idx.tobytes(), 34963)

        acc_pos = len(accessors)
        accessors.append(
            {
                "bufferView": bv_pos,
                "componentType": 5126,  # FLOAT
                "count": int(len(pos)),
                "type": "VEC3",
                "min": [float(v) for v in pos.min(axis=0)],
                "max": [float(v) for v in pos.max(axis=0)],
            }
        )
        acc_norm = len(accessors)
        accessors.append(
            {
                "bufferView": bv_norm,
                "componentType": 5126,
                "count": int(len(norm)),
                "type": "VEC3",
            }
        )
        acc_uv = len(accessors)
        accessors.append(
            {
                "bufferView": bv_uv,
                "componentType": 5126,
                "count": int(len(uv)),
                "type": "VEC2",
            }
        )
        acc_idx = len(accessors)
        accessors.append(
            {
                "bufferView": bv_idx,
                "componentType": 5125,  # UNSIGNED_INT
                "count": int(len(idx)),
                "type": "SCALAR",
            }
        )

        mesh_id = len(meshes_json)
        meshes_json.append(
            {
                "name": name,
                "primitives": [
                    {
                        "attributes": {
                            "POSITION": acc_pos,
                            "NORMAL": acc_norm,
                            "TEXCOORD_0": acc_uv,
                        },
                        "indices": acc_idx,
                        "mode": 4,  # TRIANGLES
                    }
                ],
            }
        )
        nodes_json.append({"name": name, "mesh": mesh_id})

    bin_blob = b"".join(bin_chunks)
    gltf = {
        "asset": {
            "version": "2.0",
            "generator": "MakeIt Studio Sculpted Mannequin & Garment Pipeline",
        },
        "scene": 0,
        "scenes": [{"name": "MakeItStudioRig", "nodes": list(range(len(nodes_json)))}],
        "nodes": nodes_json,
        "meshes": meshes_json,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_blob)}],
    }

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    json_pad = (4 - (len(json_bytes) % 4)) % 4
    json_bytes += b" " * json_pad

    total_length = 12 + 8 + len(json_bytes) + 8 + len(bin_blob)
    header = struct.pack("<III", 0x46546C67, 2, total_length)
    json_chunk = struct.pack("<II", len(json_bytes), 0x4E4F534A) + json_bytes
    bin_chunk = struct.pack("<II", len(bin_blob), 0x004E4942) + bin_blob

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(header + json_chunk + bin_chunk)


def main() -> None:
    t0 = time.perf_counter()
    meshes: Dict[str, Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]] = {}

    specs = [
        (
            "Mannequin_Body",
            sdf_mannequin_body,
            ((-0.32, 0.32), (0.73, 1.79), (-0.14, 0.14)),
            0.0105,
            12,
            False,
            3.0,
        ),
        (
            "Pants",
            sdf_pants,
            ((-0.25, 0.25), (0.055, 1.10), (-0.16, 0.16)),
            0.0125,
            11,
            True,
            3.2,
        ),
        (
            "Sneakers_Sole",
            sdf_sneakers_sole,
            ((-0.22, 0.22), (-0.005, 0.040), (-0.12, 0.19)),
            0.0080,
            8,
            False,
            4.0,
        ),
        (
            "Sneakers_Upper",
            sdf_sneakers_upper,
            ((-0.22, 0.22), (0.014, 0.122), (-0.12, 0.19)),
            0.0080,
            9,
            False,
            4.0,
        ),
        (
            "Oversized_Tee",
            sdf_oversized_tee,
            ((-0.37, 0.37), (0.79, 1.50), (-0.20, 0.20)),
            0.0112,
            12,
            True,
            3.8,
        ),
        (
            "Tee_Collar",
            sdf_tee_collar,
            ((-0.13, 0.13), (1.40, 1.50), (-0.12, 0.12)),
            0.0068,
            9,
            False,
            6.0,
        ),
        (
            "Heavyweight_Hoodie",
            sdf_heavyweight_hoodie,
            ((-0.38, 0.38), (0.86, 1.59), (-0.24, 0.22)),
            0.0118,
            12,
            True,
            3.6,
        ),
        (
            "Hoodie_Pocket",
            sdf_hoodie_pocket,
            ((-0.20, 0.20), (0.89, 1.12), (0.04, 0.22)),
            0.0088,
            9,
            True,
            3.6,
        ),
        (
            "Hoodie_Rib",
            sdf_hoodie_rib,
            ((-0.33, 0.33), (0.80, 0.94), (-0.19, 0.19)),
            0.0092,
            8,
            False,
            5.0,
        ),
    ]

    total_tris = 0
    for name, fn, bounds, vox, iters, split_z, uvs in specs:
        ts = time.perf_counter()
        v, n, u, f = surface_nets_extract(
            fn, bounds, voxel_size=vox, smooth_iters=iters, seam_split_z=split_z, uv_scale=uvs
        )
        tris = len(f) // 3
        total_tris += tris
        meshes[name] = (v, n, u, f)
        print(f"  [OK] {name:20s}: {len(v):6d} verts, {tris:6d} tris ({time.perf_counter() - ts:.2f}s)")

    cords, aglets = build_drawstrings_and_aglets()
    meshes["Hoodie_Drawstrings"] = cords
    meshes["Hoodie_Aglets"] = aglets
    total_tris += (len(cords[3]) + len(aglets[3])) // 3

    write_glb(OUT_GLB, meshes)
    size_kb = OUT_GLB.stat().st_size / 1024.0
    print(
        f"\nBuilt {OUT_GLB.relative_to(PROJECT_ROOT)} "
        f"({total_tris:,} triangles, {size_kb:.1f} KB) in {time.perf_counter() - t0:.2f}s"
    )


if __name__ == "__main__":
    main()
