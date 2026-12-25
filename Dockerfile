ARG RUNTIME=ghcr.io/mixtile-rockchip/mixtile-ai-kit:runtime-0.1.0
FROM ${RUNTIME}
ARG VERSION=0.1.0
ARG BUILD=8
ARG REVISION=local
LABEL org.opencontainers.image.title="Mixtile AI Kit" \
      org.opencontainers.image.source="https://github.com/mixtile-rockchip/mixtile-ai-kit" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}"
ENV MIXTILE_BUILD=${BUILD} MIXTILE_VERSION=${VERSION} MIXTILE_REVISION=${REVISION}
COPY portal/ /opt/rk3588/
