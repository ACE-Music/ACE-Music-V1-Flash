"""Quantize the looped language model to INT4 or INT8 for the vLLM worker.

Run in the vLLM environment (it provides compressed-tensors):

    python src/tools/quantize_lm.py --source WEIGHTS/lm --out WEIGHTS/lm-int4 --bits 4
    python src/tools/quantize_lm.py --source WEIGHTS/lm --out WEIGHTS/lm-int8 --bits 8

Pass the output directory to generate as --target. It holds the quantized
model.safetensors, a config.json with the compressed-tensors quantization_config,
copies of the tokenizer and loop files, and quantization.json with the error of
every projection.

No calibration data is used. Every Linear projection of the 24 decoder layers
(186 tensors) is rounded to integers in groups of 32 input columns, and each
group's clipping range is chosen by an MSE search. INT4 is asymmetric (zero
points) and INT8 is symmetric: those are the two layouts vLLM's Marlin kernel
implements. The embedding (tied output head), the norms, the GDN convolution
and the loop injection stay BF16.
"""

import argparse
import json
from pathlib import Path
import shutil
from time import perf_counter

import torch
from compressed_tensors.compressors.pack_quantized.base import PackedQuantizationCompressor
from compressed_tensors.quantization import QuantizationArgs, QuantizationScheme
from compressed_tensors.quantization.utils import calculate_qparams
from safetensors import safe_open
from safetensors.torch import save_file

PROJECTIONS = (
    "linear_attn.in_proj_qkv",
    "linear_attn.in_proj_z",
    "linear_attn.in_proj_b",
    "linear_attn.in_proj_a",
    "linear_attn.out_proj",
    "self_attn.q_proj",
    "self_attn.k_proj",
    "self_attn.v_proj",
    "self_attn.o_proj",
    "mlp.gate_proj",
    "mlp.up_proj",
    "mlp.down_proj",
)


def fake_quantize(weight, scale, zero_point, low, high):
    return (torch.clamp(torch.round(weight / scale + zero_point), low, high) - zero_point) * scale


def search_qparams(weight, args, shrinks, norm=2.4):
    """Per-group min/max clipping that minimises the |error|^norm of the dequantized weight."""
    rows, columns = weight.shape
    groups = weight.reshape(rows, columns // args.group_size, args.group_size)
    low, high = -(2 ** (args.num_bits - 1)), 2 ** (args.num_bits - 1) - 1
    minimum, maximum = groups.amin(-1), groups.amax(-1)
    best_error = torch.full_like(minimum, float("inf"))
    best_scale = torch.empty_like(minimum)
    best_zero = torch.empty_like(minimum)
    for shrink in shrinks:
        scale, zero = calculate_qparams(minimum * shrink, maximum * shrink, args)
        # The checkpoint stores BF16 scales; search with the values the kernel will read.
        scale = scale.to(torch.bfloat16).float()
        zero = zero.float()
        restored = fake_quantize(groups, scale[..., None], zero[..., None], low, high)
        error = (restored - groups).abs().pow(norm).sum(-1)
        better = error < best_error
        best_error = torch.where(better, error, best_error)
        best_scale = torch.where(better, scale, best_scale)
        best_zero = torch.where(better, zero, best_zero)
    return best_scale, best_zero


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--source", type=Path, required=True, help="BF16 language model directory")
    parser.add_argument("--out", type=Path, required=True, help="directory for the quantized checkpoint")
    parser.add_argument("--bits", type=int, default=4, choices=(4, 8))
    parser.add_argument("--group-size", type=int, default=32, choices=(32, 64, 128))
    parser.add_argument(
        "--symmetric",
        action=argparse.BooleanOptionalAction,
        default=None,
        help="default: symmetric for 8 bits, asymmetric for 4 bits (what Marlin supports)",
    )
    parser.add_argument("--no-search", action="store_true", help="plain min/max rounding without the clipping search")
    parser.add_argument(
        "--w8a8",
        action="store_true",
        help="INT8 weights with dynamic per-token INT8 activations (int-quantized) "
        "instead of a packed weight-only scheme",
    )
    # On a GPU, compressed-tensors rounds with a Triton kernel written for CUDA; under ROCm it
    # fails to compile (`__nv_rintf`), so an AMD card quantizes on the CPU (about three minutes).
    nvidia = torch.cuda.is_available() and not torch.version.hip
    parser.add_argument("--device", default="cuda" if nvidia else "cpu")
    args = parser.parse_args()

    if args.w8a8:
        from compressed_tensors.compressors.naive_quantized.base import IntQuantizationCompressor

        symmetric, fmt = True, "int-quantized"
        weights = QuantizationArgs(num_bits=8, type="int", symmetric=True, strategy="channel", dynamic=False)
        activations = QuantizationArgs(num_bits=8, type="int", symmetric=True, strategy="token", dynamic=True)
        scheme = QuantizationScheme(targets=["Linear"], weights=weights, input_activations=activations, format=fmt)
        compressor = IntQuantizationCompressor
    else:
        symmetric = args.bits == 8 if args.symmetric is None else args.symmetric
        fmt = "pack-quantized"
        weights = QuantizationArgs(
            num_bits=args.bits,
            type="int",
            symmetric=symmetric,
            strategy="group",
            group_size=args.group_size,
            observer="minmax" if args.no_search else "mse",
        )
        activations = None
        scheme = QuantizationScheme(targets=["Linear"], weights=weights, format=fmt)
        compressor = PackedQuantizationCompressor
    shrinks = [1.0] if args.no_search else [1 - 0.02 * step for step in range(21)]

    args.out.mkdir(parents=True, exist_ok=True)
    started = perf_counter()
    output, report = {}, []
    with safe_open(str(args.source / "model.safetensors"), framework="pt", device="cpu") as archive:
        names = list(archive.keys())
        for index, name in enumerate(names):
            tensor = archive.get_tensor(name)
            module = name.removesuffix(".weight")
            if not (name.endswith(".weight") and module.endswith(PROJECTIONS) and ".layers." in name):
                output[name] = tensor
                continue
            if tensor.ndim != 2 or tensor.shape[1] % args.group_size:
                raise ValueError(f"{name}: unexpected projection shape {tuple(tensor.shape)}")
            weight = tensor.to(args.device, torch.float32)
            if args.w8a8:
                # The W8A8 preset: one scale per output channel, activations per token at
                # inference time, so no calibration data is needed here.
                scale = weight.abs().amax(dim=1, keepdim=True).clamp_min(1e-8) / 127.0
                state = compressor.compress({"weight": weight, "weight_scale": scale}, scheme)
            else:
                scale, zero = search_qparams(weight, weights, shrinks)
                state = compressor.compress(
                    {"weight": weight, "weight_scale": scale, "weight_zero_point": zero.to(torch.int8)}, scheme
                )
            state["weight_scale"] = state["weight_scale"].to(torch.bfloat16)
            restored = compressor.decompress(
                {key: value.float() if key == "weight_scale" else value for key, value in state.items()}, scheme
            )["weight"]
            relative = float((restored - weight).norm() / weight.norm())
            report.append({"name": module, "shape": list(tensor.shape), "relative_error": relative})
            for key, value in state.items():
                output[f"{module}.{key}"] = value.cpu().contiguous()
            if index % 40 == 0:
                print(f"{index}/{len(names)} {module} rel_err={relative:.4f}", flush=True)
    if len(report) != 186:
        raise ValueError(f"expected 186 quantized projections, found {len(report)}")
    save_file(output, str(args.out / "model.safetensors"), metadata={"format": "pt"})

    config = json.loads((args.source / "config.json").read_text(encoding="utf-8"))
    import compressed_tensors

    config["quantization_config"] = {
        "config_groups": {
            "group_0": {
                "format": fmt,
                "input_activations": None
                if activations is None
                else {
                    "actorder": None,
                    "block_structure": None,
                    "dynamic": True,
                    "group_size": None,
                    "num_bits": 8,
                    "observer": None,
                    "observer_kwargs": {},
                    "scale_dtype": None,
                    "strategy": "token",
                    "symmetric": True,
                    "type": "int",
                    "zp_dtype": None,
                },
                "output_activations": None,
                "targets": ["Linear"],
                "weights": {
                    "actorder": None,
                    "block_structure": None,
                    "dynamic": False,
                    "group_size": None if args.w8a8 else args.group_size,
                    "num_bits": 8 if args.w8a8 else args.bits,
                    "observer": "minmax" if args.w8a8 else weights.observer,
                    "observer_kwargs": {},
                    "scale_dtype": None,
                    "strategy": "channel" if args.w8a8 else "group",
                    "symmetric": True if args.w8a8 else symmetric,
                    "type": "int",
                    "zp_dtype": None if (args.w8a8 or symmetric) else "torch.int8",
                },
            }
        },
        "format": fmt,
        "global_compression_ratio": None,
        "ignore": ["lm_head"],
        "kv_cache_scheme": None,
        "quant_method": "compressed-tensors",
        "quantization_status": "compressed",
        "sparsity_config": {},
        "transform_config": {},
        "version": compressed_tensors.__version__,
    }
    (args.out / "config.json").write_text(json.dumps(config, indent=2), encoding="utf-8")
    for path in args.source.iterdir():
        if path.name in ("model.safetensors", "config.json"):
            continue
        target = args.out / path.name
        if path.is_dir():
            shutil.copytree(path, target, dirs_exist_ok=True)
        else:
            shutil.copy2(path, target)

    errors = [row["relative_error"] for row in report]
    summary = {
        "source": args.source.name,
        "scheme": "W8A8" if args.w8a8 else f"W{args.bits}A16",
        "bits": 8 if args.w8a8 else args.bits,
        "group_size": None if args.w8a8 else args.group_size,
        "symmetric": True if args.w8a8 else symmetric,
        "method": "rtn-minmax" if (args.w8a8 or args.no_search) else "rtn-mse-clip",
        "projections": len(report),
        "mean_relative_error": sum(errors) / len(errors),
        "max_relative_error": max(errors),
        "bytes": (args.out / "model.safetensors").stat().st_size,
        "seconds": perf_counter() - started,
    }
    (args.out / "quantization.json").write_text(json.dumps({**summary, "layers": report}, indent=1), encoding="utf-8")
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()
