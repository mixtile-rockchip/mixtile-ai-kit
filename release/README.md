# Build and release Mixtile AI Kit

The [Dockerfile](../Dockerfile) adds the web portal to the model-free ARM64
runtime. Both images share the [Mixtile AI Kit package](https://github.com/orgs/mixtile-rockchip/packages/container/package/mixtile-ai-kit).

## Local build

Run from the repository root with Docker Buildx. Use a new semantic version
and increment the internal build number for each update. The host uses the
build number to prevent downgrades. The runtime tag changes only when the
runtime itself changes.

Prepare the demo videos once with `./release/prepare-videos.sh` using curl,
FFmpeg with libx264 and ffprobe. The script cuts four silent 720p30 samples
from [Huu Huynh's street footage](https://www.pexels.com/video/25947490/).
To use existing H.264 clips at their own frame rates, pass a directory
containing `shibuya-00.mp4` through `shibuya-03.mp4` as the first argument.
The files stay outside Git. Live cameras keep their own frame rates.

```bash
IMAGE=ghcr.io/mixtile-rockchip/mixtile-ai-kit
VERSION=0.2.3
BUILD=12
RUNTIME="$IMAGE:runtime-0.2.1"
python3 -B -m unittest discover -s tests
docker buildx build --platform linux/arm64 --load --network=none \
  --build-arg RUNTIME="$RUNTIME" --build-arg VERSION="$VERSION" \
  --build-arg BUILD="$BUILD" --build-arg REVISION="$(git rev-parse HEAD)" \
  -t "$IMAGE:$VERSION" .
docker image inspect "$IMAGE:$VERSION" --format '{{.Os}}/{{.Architecture}} {{.Config.Labels}}'
```

## Publish an update

Tag the tested commit as `v$VERSION`. Publish the versioned ARM64 application
image to GHCR and point `latest` at the same registry manifest. Preserve the
versioned tag. Use the registry digest in a file named `latest.json`.
Replace the placeholder below with its 64 lowercase hexadecimal digits.

```json
{
  "version": "0.2.3",
  "build": 12,
  "digest": "sha256:<digest>",
  "notes": "Browse bilingual guides for 18 AI applications by chip and run updated C++, Python and HTTP examples."
}
```

Attach the file to the GitHub release and mark it as the latest release.
The host reads the [update manifest](https://github.com/mixtile-rockchip/mixtile-ai-kit/releases/latest/download/latest.json)
and pulls the matching digest from this package. Check with
`./install.sh --check`. To refresh the host scripts and systemd units,
run `git pull --ff-only && ./install.sh`.
