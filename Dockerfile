# Self-contained static site: the built site/ is baked in, nothing is fetched at runtime.
FROM nginxinc/nginx-unprivileged:1.31-alpine

ARG REVISION=unknown
ARG CREATED=unknown
ARG VERSION=dev

LABEL org.opencontainers.image.title="IGEL Knowledge" \
      org.opencontainers.image.description="Search IGEL OS, UMS and Cloud Gateway issue notes, browse releases and check support status." \
      org.opencontainers.image.source="https://github.com/erikgraa/igel-knowledge" \
      org.opencontainers.image.url="https://igel.graa.dev/" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.created="${CREATED}" \
      org.opencontainers.image.version="${VERSION}"

COPY container/nginx.conf /etc/nginx/conf.d/default.conf
COPY site/ /usr/share/nginx/html/

RUN for asset in data.js feed.json feed.xml api/featured.json api/releases.json api/os.json api/ums.json api/latest.json api/support.json; do \
      test -s "/usr/share/nginx/html/$asset" || { echo "Missing $asset: run python scripts/build.py --offline before docker build" >&2; exit 1; }; \
    done

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
