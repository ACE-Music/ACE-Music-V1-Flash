#!/bin/bash
# Draws the open deck of the cassette and the tapes (radio-door, -well, -white, -tall-…, -tape…, -blank….webp): render.sh FOLDER [SAMPLES], on a computer with an NVIDIA card.
# scene.py makes the scene out of that of the set (../radio.cu), with a door that opens and a tape that is anywhere. Every layer lies on a film
# that goes with its part, so the page can go over from one position into the next. 64 samples are enough to look at a change, the page has 768.
# PYTHON names a Python with NumPy and Pillow, NVCC the compiler.
set -eu
here=$(cd "$(dirname "$0")" && pwd) folder=$1 n=${2:-768} python=${PYTHON:-python3}
mkdir -p "$folder/parts"
"$python" "$here/scene.py" "$folder"
cp "$here/../shapes.h" "$folder"
cd "$folder"
"$python" "$here/../print.py"
"${NVCC:-nvcc}" -O3 -std=c++17 --use_fast_math -o scene deck.cu
go() { f=$1; shift; ./scene out "parts/$f.bin" spp "$n" "$@"; }
open="ajar 1 free 1"
for name in wide tall; do
  if [ $name = wide ]; then eye="ex 136" bx=67 by=92 kx=-2 ky=126 kw=65 kh=40; else eye="ex 75 ey -30 tall 1" bx=75 by=116 kx=3 ky=212 kw=40 kh=34; fi
  door="film 1 x0 $((bx - 62)) y0 $((by - 44)) wide 124 high 85 ppm 4.6"
  well="film 0 x0 $((bx - 59)) y0 $((by - 39)) wide 118 high 78 ppm 4.6"
  around="film 0 x0 $((bx - 97)) y0 $((by - 54)) wide 196 high 134 ppm 2.4 layer 1"
  for a in 0 14 28; do go $name-front-$a $eye $open layer 4 plane 2 $door door $a; done
  for a in 0 28; do go $name-hold-$a $eye $open layer 2 plane -7 $door door $a; done
  go $name-well-1 $eye $open layer 1 $well door 28
  go $name-well-0 $eye $open layer 1 $well door 28 tape 0
  go $name-around-0 $eye ajar 1 free 1 door 0 $around
  go $name-around-1 $eye ajar 1 free 1 door 28 $around
  go $name-rec $eye rec 1 keys 1 x0 $kx y0 $ky wide $kw high $kh ppm 4
  go $name-white $eye shell 1 x0 $((bx - 54)) y0 $((by - 36)) wide 108 high 72 ppm 4.6
done
# The tape, black and white, in seven poses: closed, in the open door, above it, facing us, turned to both sides, leaning back.
i=0
while read -r pose; do
  for shell in 0 1; do
    for film in "2 15.5 58.5 103 67" "3 15.5 -13 103 12" "4 -13 58.5 12 67" "5 -13 58.5 12 67"; do
      set -- $film
      go tape-$shell-$i-$1 ex 136 ajar 1 layer 3 shell $shell $pose film $1 x0 $2 y0 $3 wide $4 high $5 ppm 4
    done
  done
  i=$((i + 1))
done <<'P'
free 1 door 0
free 1 door 28
free 1 door 28 lift 66 tz -1
free 2 door 28 ty -50 tz 110
free 2 door 28 ty -20 tz 110 ry 45
free 2 door 28 ty -20 tz 110 ry -45
free 2 door 28 ty -20 tz 110 rx -35
P
"$python" "$here/layers.py"
