#!/usr/bin/env bash
# Prepare the four demo clips at image build time. Live sources are never resampled.
set -euo pipefail
source_path=${1:+"$(realpath -- "$1")"}
cd "$(dirname "$0")/.."
mkdir -p samples
work=$(mktemp -d samples/.prepare.XXXXXX)
trap 'rm -rf -- "$work"' EXIT

if [[ -d $source_path ]]; then
    for n in 0 1 2 3; do
        cp "$source_path/shibuya-0$n.mp4" "$work/"
    done
else
    # Huu Huynh, Pexels video 25947490, 720p60 rendition.
    if [[ -z $source_path ]]; then
        source_path="$work/source.mp4"
        curl -fsSL --retry 3 https://videos.pexels.com/video-files/25947490/11922562_1280_720_60fps.mp4 \
            -o "$source_path"
    fi
    echo "7d1230fcdd0b4f8f01017364a489261c9baf3a7f170d21f2b8e4bcbc5410ac91  $source_path" | sha256sum -c -
    ffmpeg -nostdin -v error -i "$source_path" -map 0:v:0 -an -vf fps=30 \
        -c:v libx264 -pix_fmt yuv420p -crf 18 -force_key_frames 'expr:eq(n,483)+eq(n,965)+eq(n,1448)' \
        -f segment -segment_frames 483,965,1448 -reset_timestamps 1 "$work/shibuya-%02d.mp4"
fi

for n in 0 1 2 3; do
    clip="$work/shibuya-0$n.mp4"
    format=$(ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height,avg_frame_rate \
        -of csv=p=0 "$clip")
    if [[ $format != h264,* ]] || [[ ! -d $source_path && $format != h264,1280,720,30/1 ]]; then
        echo "Unexpected demo video format for $clip ($format)" >&2
        exit 1
    fi
    printf '%s %s\n' "${clip##*/}" "$format"
done
mv "$work"/shibuya-0[0-3].mp4 samples/
