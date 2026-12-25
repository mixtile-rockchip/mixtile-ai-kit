# Build and release Mixtile AI Kit

The [Dockerfile](../Dockerfile) adds the web portal to the model-free ARM64
runtime. Both images share the [Mixtile AI Kit package](https://github.com/orgs/mixtile-rockchip/packages/container/package/mixtile-ai-kit).

## Local build

Run from the repository root with Docker Buildx. Use a new semantic version
and increment the internal build number for each update. The host uses the
build number to prevent downgrades. The runtime tag changes only when the
runtime itself changes.

```bash
IMAGE=ghcr.io/mixtile-rockchip/mixtile-ai-kit
VERSION=0.1.0
BUILD=8
RUNTIME="$IMAGE:runtime-0.1.0"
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
  "version": "0.1.0",
  "build": 8,
  "digest": "sha256:<digest>",
  "notes": "First release for RK3568 and RK3588."
}
```

Attach the file to the GitHub release and mark it as the latest release.
The host reads the [update manifest](https://github.com/mixtile-rockchip/mixtile-ai-kit/releases/latest/download/latest.json)
and pulls the matching digest from this package. Check with
`./install.sh --check`. To refresh the host scripts and systemd units,
run `git pull --ff-only && ./install.sh`.
