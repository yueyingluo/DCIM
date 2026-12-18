#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
master=out/master.mp4
encoder=(-v error -y -i "$master" -c:v libx264 -b:v 880k -preset medium -pix_fmt yuv420p -passlogfile out/h264)
ffmpeg "${encoder[@]}" -pass 1 -an -f null /dev/null
ffmpeg "${encoder[@]}" -pass 2 -movflags +faststart -c:a copy Tuyu.mp4
# Open on the resolved logo so static image clients have a usable poster.
ffmpeg -v error -y -i "$master" -vf "select='between(n,45,78)+between(n,114,167)+between(n,198,253)+between(n,468,546)+between(n,614,688)',setpts=N/30/TB,fps=10,scale=864:486:flags=lanczos" -an -c:v libwebp_anim -quality 68 -loop 0 preview.webp
