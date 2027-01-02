#!/bin/sh
# Draws the mixing desk of Radio (radio-console*.webp) on a computer with an NVIDIA card: render.sh [SAMPLES] [QUALITY], in this folder.
# Before it, on a Mac for its fonts: python prints.py, and its .bin files brought here. After it: facts.py ../../../web/radio-console.js.
# 1536 samples took 40 minutes for the large picture on an H100 that others used too, and some 15 for the rest; 64 are enough to look at a change.
set -eu
python=${PYTHON:-python3} nvcc=${NVCC:-/usr/local/cuda-13/bin/nvcc}
build() { [ "$1" -nt "$1.cu" ] && [ "$1" -nt ../light.h ] && [ "$1" -nt ../shapes.h ] || "$nvcc" -arch=sm_90 -O3 -std=c++17 --use_fast_math -diag-suppress 177 -I.. -o "$1" "$1.cu"; }
build console; build room
ln -sf console scene
"$python" plan.py "${1:-1536}"
./room out room.bin ex 36 ey -20 lens 4.2 x0 -420 y0 -205 wide 912 high 128 ppm 1 spp 1200
sh parts.sh
mkdir -p out
"$python" layers.py "${2:-85}"
