#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
master=out/master.mp4
encoder=(-v error -y -i "$master" -c:v libx264 -b:v 880k -preset medium -pix_fmt yuv420p -passlogfile out/h264)
ffmpeg "${encoder[@]}" -pass 1 -an -f null /dev/null
ffmpeg "${encoder[@]}" -pass 2 -movflags +faststart -c:a copy Tuyu.mp4
# Keep the full timeline. Each 12.5 fps frame lasts exactly 80 ms in WebP.
ffmpeg -v error -y -i "$master" -vf "fps=25/2,scale=864:486:flags=lanczos" -an -c:v libwebp_anim -quality 60 -loop 0 preview.webp
