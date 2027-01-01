"""Fused Triton-MUSA kernels for ACE-Music-V1-Flash DiT (Qwen3.5 hybrid GDN + FullAttn)."""

import torch
import triton
import triton.language as tl


@triton.jit
def _rmsnorm_kernel(
    x_ptr,
    w_ptr,
    out_ptr,
    WIDTH: tl.constexpr,
    BLOCK: tl.constexpr,
    EPS: tl.constexpr,
    BETA: tl.constexpr,
    INPUT_DTYPE: tl.constexpr,
):
    row = tl.program_id(0).to(tl.int64)
    cols = tl.arange(0, BLOCK)
    mask = cols < WIDTH
    base = row * WIDTH
    x = tl.load(x_ptr + base + cols, mask=mask, other=0.0).to(tl.float32)
    var = tl.sum(tl.where(mask, x * x, 0.0), axis=0) / WIDTH
    inv = tl.rsqrt(var + EPS)
    w = (tl.load(w_ptr + cols, mask=mask, other=0.0).to(tl.float32) + BETA).to(INPUT_DTYPE).to(tl.float32)
    tl.store(out_ptr + base + cols, (x * inv * w).to(INPUT_DTYPE), mask=mask)


@triton.jit
def _add_rmsnorm_kernel(
    res_ptr,
    x_ptr,
    w_ptr,
    out_res_ptr,
    out_norm_ptr,
    WIDTH: tl.constexpr,
    BLOCK: tl.constexpr,
    EPS: tl.constexpr,
    BETA: tl.constexpr,
    INPUT_DTYPE: tl.constexpr,
):
    row = tl.program_id(0).to(tl.int64)
    cols = tl.arange(0, BLOCK)
    mask = cols < WIDTH
    base = row * WIDTH
    r = tl.load(res_ptr + base + cols, mask=mask, other=0.0).to(tl.float32)
    x = tl.load(x_ptr + base + cols, mask=mask, other=0.0).to(tl.float32)
    tot = (r + x).to(INPUT_DTYPE)
    tl.store(out_res_ptr + base + cols, tot, mask=mask)
    xf = tot.to(tl.float32)
    var = tl.sum(tl.where(mask, xf * xf, 0.0), axis=0) / WIDTH
    inv = tl.rsqrt(var + EPS)
    w = (tl.load(w_ptr + cols, mask=mask, other=0.0).to(tl.float32) + BETA).to(INPUT_DTYPE).to(tl.float32)
    tl.store(out_norm_ptr + base + cols, (xf * inv * w).to(INPUT_DTYPE), mask=mask)


@triton.jit
def _silu_mul_strided_kernel(
    gate_up_ptr,
    out_ptr,
    stride_t,
    WIDTH: tl.constexpr,
    BLOCK: tl.constexpr,
    INPUT_DTYPE: tl.constexpr,
):
    row = tl.program_id(0).to(tl.int64)
    cols = tl.program_id(1) * BLOCK + tl.arange(0, BLOCK)
    mask = cols < WIDTH
    base = row * stride_t
    g = tl.load(gate_up_ptr + base + cols, mask=mask, other=0.0).to(tl.float32)
    u = tl.load(gate_up_ptr + base + WIDTH + cols, mask=mask, other=0.0).to(tl.float32)
    sg = (g * tl.sigmoid(g)).to(INPUT_DTYPE).to(tl.float32)
    tl.store(out_ptr + row * WIDTH + cols, (sg * u).to(INPUT_DTYPE), mask=mask)


def fused_rmsnorm(x: torch.Tensor, weight: torch.Tensor, eps: float = 1e-6, beta: float = 1.0) -> torch.Tensor:
    out = torch.empty_like(x)
    width = x.shape[-1]
    rows = x.numel() // width
    block = triton.next_power_of_2(width)
    _rmsnorm_kernel[(rows,)](
        x, weight, out,
        WIDTH=width, BLOCK=block, EPS=eps, BETA=beta,
        INPUT_DTYPE=tl.bfloat16 if x.dtype is torch.bfloat16 else tl.float16,
        num_warps=max(4, block // 256),
    )
    return out


def fused_add_rmsnorm(res: torch.Tensor, x: torch.Tensor, weight: torch.Tensor, eps: float = 1e-6, beta: float = 1.0):
    out_res = torch.empty_like(x)
    out_norm = torch.empty_like(x)
    width = x.shape[-1]
    rows = x.numel() // width
    block = triton.next_power_of_2(width)
    _add_rmsnorm_kernel[(rows,)](
        res, x, weight, out_res, out_norm,
        WIDTH=width, BLOCK=block, EPS=eps, BETA=beta,
        INPUT_DTYPE=tl.bfloat16 if x.dtype is torch.bfloat16 else tl.float16,
        num_warps=max(4, block // 256),
    )
    return out_res, out_norm


def fused_silu_mul_merged(gate_up: torch.Tensor) -> torch.Tensor:
    """gate_up: [..., 2*I] -> out: [..., I]"""
    width = gate_up.shape[-1] // 2
    rows = gate_up.numel() // (2 * width)
    out = torch.empty(gate_up.shape[:-1] + (width,), dtype=gate_up.dtype, device=gate_up.device)
    block = 1024
    _silu_mul_strided_kernel[(rows, triton.cdiv(width, block))](
        gate_up, out, gate_up.stride(-2),
        WIDTH=width, BLOCK=block,
        INPUT_DTYPE=tl.bfloat16 if gate_up.dtype is torch.bfloat16 else tl.float16,
        num_warps=4,
    )
    return out
