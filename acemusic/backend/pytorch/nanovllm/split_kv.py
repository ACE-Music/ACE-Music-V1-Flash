"""Optional split-KV decode for the Flash GQA layout on Windows ROCm gfx1151.

Each partition processes interleaved time tiles and accumulates its maximum,
unnormalized mass and weighted values in float32. Empty partitions write a
neutral triple. The merge rescales each triple to the global maximum before
normalization. Both launches read or produce fixed-size buffers. Only the
device-side context length changes during graph replay.
"""

import sys

import torch
import triton
import triton.language as tl

HEADS, KV_HEADS, DIM = 8, 2, 256
SPLITS = 16
TILE = 32


def supported(device):
    if sys.platform != "win32" or not torch.version.hip or device.type != "cuda":
        return False
    with torch.cuda.device(device):
        target = triton.runtime.driver.active.get_current_target()
    return target.backend == "hip" and str(target.arch).split(":")[0] == "gfx1151" and target.warp_size == 32


def prepare(cache, heads):
    """Allocate 129 KiB once per single-stream runner, before graph capture."""
    device = cache.ctx.device
    if heads != HEADS or cache.ctx.dtype != torch.int32 or cache.ctx.numel() != 1:
        return None
    for t in (cache.k, cache.v):
        if (
            t.ndim != 4
            or t.shape[1:] != (cache.max_seq, KV_HEADS, DIM)
            or t.dtype != torch.bfloat16
            or t.device != device
            or not t.is_contiguous()
        ):
            return None
    if not supported(device):
        return None
    return tuple(
        torch.empty(shape, device=device, dtype=torch.float32)
        for shape in ((HEADS, SPLITS, DIM), (HEADS, SPLITS), (HEADS, SPLITS))
    )


@triton.jit
def _partials(
    Q, K, V, CTX, P, MAX, MASS, SCALE, D: tl.constexpr, GQA: tl.constexpr, NS: tl.constexpr, BT: tl.constexpr
):
    # Each program takes every NS-th block, covering [0,ctx) exactly once per head.
    # Four neighbouring programs read the same KV head for different queries.
    h = tl.program_id(0)
    part = tl.program_id(1)
    kv = h // GQA
    n = tl.load(CTX)
    col = tl.arange(0, D)
    q = tl.load(Q + h * D + col).to(tl.float32)
    acc = tl.zeros((D,), tl.float32)
    mx = -float("inf")
    z = 0.0
    start = part * BT
    while start < n:
        t = start + tl.arange(0, BT)
        valid = t < n
        # Flat [time,2,256], as allocated by StaticKVCache. Row-major loads.
        offs = (t[:, None] * 2 + kv) * D + col[None, :]
        k = tl.load(K + offs, mask=valid[:, None], other=0.0).to(tl.float32)
        score = tl.sum(k * q[None, :], axis=1) * SCALE
        score = tl.where(valid, score, -float("inf"))
        new_mx = tl.maximum(mx, tl.max(score, axis=0))
        correction = tl.exp(mx - new_mx)
        w = tl.exp(score - new_mx)
        v = tl.load(V + offs, mask=valid[:, None], other=0.0).to(tl.float32)
        acc = acc * correction + tl.sum(w[:, None] * v, axis=0)
        z = z * correction + tl.sum(w, axis=0)
        mx = new_mx
        start += BT * NS
    # Empty partitions overwrite stale results with the neutral triple.
    i = h * NS + part
    tl.store(P + i * D + col, acc)
    tl.store(MAX + i, mx)
    tl.store(MASS + i, z)


@triton.jit
def _merge(P, MAX, MASS, OUT, D: tl.constexpr, NS: tl.constexpr):
    h = tl.program_id(0)
    i = h * NS + tl.arange(0, NS)
    col = tl.arange(0, D)
    mx = tl.load(MAX + i)
    z = tl.load(MASS + i)
    peak = tl.max(mx, axis=0)
    peak = tl.where(peak == -float("inf"), 0.0, peak)
    w = tl.exp(mx - peak)
    denom = tl.sum(w * z, axis=0)
    acc = tl.load(P + i[:, None] * D + col[None, :])
    y = tl.sum(acc * w[:, None], axis=0) / tl.where(denom > 0.0, denom, 1.0)
    tl.store(OUT + h * D + col, y.to(tl.bfloat16))


def decode(q, k, v, ctx, scale, out, scratch):
    """The caller owns scratch and serializes all visits on one stream."""
    p, mx, z = scratch
    _partials[(HEADS, SPLITS)](
        q, k, v, ctx, p, mx, z, scale, D=DIM, GQA=HEADS // KV_HEADS, NS=SPLITS, BT=TILE, num_warps=4, num_stages=1
    )
    _merge[(HEADS,)](p, mx, z, out, D=DIM, NS=SPLITS, num_warps=4, num_stages=1)
    return out
