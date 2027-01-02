#!/bin/sh
# Draws the record player of Radio (radio-record*.webp): render.sh FOLDER [SAMPLES], on a computer with an NVIDIA card.
# Two arrangements and what they share; 1024 samples took 23 minutes on an H100 that others used too, 32 are enough to look at a change.
# The numbers it prints belong into K of radio-record.js. PYTHON names a Python with NumPy and Pillow.
set -eu
folder=$1 samples=${2:-1024} python=${PYTHON:-python3}
sh build.sh
mkdir -p "$folder"
# part FILE SAMPLES PIXELS-PER-MM X Y WIDE HIGH [what is different]
part() {
  file=$1 count=$2 scale=$3 x=$4 y=$5 wide=$6 high=$7; shift 7
  ./scene out "$folder/$file.bin" spp "$count" ppm "$scale" x0 "$x" y0 "$y" wide "$wide" high "$high" ey 430 ez 950 lens 3 "$@"
}
W="ex 331 page 1" T="ex 277 tall 1 page 1" few=$((samples < 512 ? samples : 512))
part wide "$samples" 3.6 -150 -120 960 600 $W
part wide-keys "$samples" 3.6 356 288 296 34 $W keys 63
part tall "$samples" 2.6 -122 -90 512 760 $T
part tall-keys "$samples" 2.6 -20 446 308 46 $T keys 63
part cone "$few" 1.5 358 114 216 166 $W solo 2 cone 1
part empty "$few" 2 12 11 308 308 $W disc 0
part light "$few" 1.6 -70 -80 460 420 $W flat 1
# The arm at eight angles, each on a plane that turns with it, as high as its head lies.
for i in 0 1 2 3 4 5 6 7; do
  set -- $("$python" -c "import math; a = math.radians(-10 + 44.6 * $i / 7); print(a, a + math.pi / 2)")
  part "arm$i" "$samples" 3.6 -62 -30 288 52 $W arm 1 solo 1 gobo 0 angle "$1" turn "$2" tx 313 ty 47 tz 22.3
done
"$python" layers.py "$folder" 86
