#!/bin/sh
# Draws the pictures of the DJ booth (radio-booth-*.webp) anew: render.sh radio-booth|radio-booth-tall [SAMPLES] [QUALITY]
# `radio-booth` comes first; the upright one uses the numbers it leaves. NVCC and PYTHON name the programs.
# Afterwards the printed numbers belong into `K` of radio-booth.js, which also has the places of the parts named here.
set -eu
name=$1 samples=${2:-64} quality=${3:-80}
folder=parts-$name
mkdir -p "$folder"
case $name in
  radio-booth) program=scene flag="" fine=4.2 eye="ex 0 ey 600 ez 600" all="-460 -60 920 480" keys="-298 340 212 29" knobs="-67 145 134 99" cross="-26 317 58 48" ;;
  radio-booth-tall) program=scene-tall flag=-DTALL fine=4.4 eye="ex 0 ey 600 ez 600 phones 0" all="-150 -20 300 430" keys="-90 280 180 29" knobs="-88 246 176 31" cross="" ;;
  *) echo "radio-booth or radio-booth-tall" >&2; exit 2 ;;
esac
[ "$program" -nt booth.cu ] || "${NVCC:-nvcc}" -arch=sm_90 -O3 -std=c++17 --use_fast_math -I.. $flag -o "$program" booth.cu
# part FILE SAMPLES X Y WIDE HIGH [what is different]
part() {
  file=$1 count=$2 x=$3 y=$4 wide=$5 high=$6
  shift 6
  ./$program out "$folder/$file.bin" spp "$count" ppm "$fine" x0 "$x" y0 "$y" wide "$wide" high "$high" $eye "$@"
}
part all "$samples" $all
part mask 64 $all mask 1
part keys "$samples" $keys keys 63
part knobs "$samples" $knobs white 1
[ -z "$cross" ] || part cross "$samples" $cross caps 3 cross 0
"${PYTHON:-python3}" layers.py "$name" "$quality"
