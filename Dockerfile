ARG RUNTIME=ghcr.io/mixtile-rockchip/mixtile-ai-kit:runtime-0.2.1
FROM ${RUNTIME}
# Require the four full-rate clips instead of inheriting the old runtime samples.
COPY samples/shibuya-00.mp4 samples/shibuya-01.mp4 samples/shibuya-02.mp4 samples/shibuya-03.mp4 /opt/rk3588/videos/
ARG VERSION=0.2.4
ARG BUILD=13
ARG REVISION=local
LABEL org.opencontainers.image.title="Mixtile AI Kit" \
      org.opencontainers.image.source="https://github.com/mixtile-rockchip/mixtile-ai-kit" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}"
ENV MIXTILE_BUILD=${BUILD} MIXTILE_VERSION=${VERSION} MIXTILE_REVISION=${REVISION}
COPY build/search/gme /opt/rk3588/rk1820-tools/apps/gme
COPY portal/ /opt/rk3588/
