#!/bin/sh
# Draws the picture of Radio (src/web/radio-*.webp) anew: render.sh radio|radio-tall FOLDER [SAMPLES]
# `radio` comes first; `radio-tall`, for a phone, uses the hubs and the numbers it leaves in FOLDER.
# Needs an NVIDIA card with CUDA's nvcc, and Python with NumPy and Pillow (PYTHON names it). With 1536
# samples the wide set takes about half an hour on an H100; 64 are enough to look at a change.
# Afterwards, copy FOLDER/*.webp to src/web and the printed numbers into `K` of src/web/radio-scene.js,
# which also has the positions and sizes of the pieces named here.
set -eu
name=$1 folder=$2 samples=${3:-1536}
here=$(cd "$(dirname "$0")" && pwd) python=${PYTHON:-python3}
mkdir -p "$folder"
cd "$folder"
[ radio-render -nt "$here/radio.cu" ] || nvcc -O3 -std=c++17 --use_fast_math -o radio-render "$here/radio.cu"
"$python" "$here/print.py"
case $name in
  radio) fine=4.6 set="ex 136" all="-250 -150 780 400" keys="4 132.5 268 29" bay="13 56 108 72" cone="-106 52 104 104" left="39.75 83.4" right="82.25 83.4" ;;
  radio-tall) fine=5.4 set="ex 75 ey -30 tall 1" all="-60 -90 270 430" keys="5 215.5 140 29" bay="21 80 108 72" cone="10 158 130 58" left="" ;;
  *) echo "radio or radio-tall" >&2; exit 2 ;;
esac
# part FILE SAMPLES PIXELS-PER-MM X Y WIDE HIGH [what is different]
part() {
  file=$1 count=$2 scale=$3 x=$4 y=$5 wide=$6 high=$7
  shift 7
  ./radio-render out "$file.bin" spp "$count" ppm "$scale" x0 "$x" y0 "$y" wide "$wide" high "$high" $set "$@"
}
part all "$samples" $fine $all
part keys "$samples" $fine $keys keys 63
part bay "$samples" $fine $bay tape 0
part cone "$samples" $fine $cone push 3.4
if [ -n "$left" ]; then
  rm -f k.json
  part hub0 "$samples" 6 $left 12 12 frames 48
  part hub1 "$samples" 6 $right 12 12 frames 48
fi
"$python" "$here/layers.py" "$name" 80
