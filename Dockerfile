# The guides' image. The build stage installs the pinned compiler, checks every
# example, builds the static tree and the pages server, and checks the tree.
# The final stage carries only the server and the tree, and runs as uid 10001.
FROM ubuntu:24.04 AS build
RUN printf 'Acquire::ForceIPv4 "true";\nAcquire::Retries "5";\n' > /etc/apt/apt.conf.d/99guides \
 && ok=0; for attempt in 1 2 3; do \
      if apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git build-essential libgc-dev libpcre2-dev libevent-dev; then ok=1; break; fi; \
      echo "apt attempt $attempt failed; retrying" >&2; sleep 20; \
    done; rm -rf /var/lib/apt/lists/*; [ "$ok" = 1 ]
RUN curl -fsSL https://raw.githubusercontent.com/iyilang/iyi/v0.22.0/install.sh | IYI_VERSION=0.22.0 IYI_PREFIX=/opt/iyi sh
ENV PATH=/opt/iyi/bin:$PATH IYI_CACHE_DIR=/iyi-cache
WORKDIR /src
COPY . .
RUN iyi fmt --check guides.iyi src ci negotiation_test.iyi highlight \
 && iyi build guides.iyi -o /usr/local/bin/guides \
 && iyi build --crystal highlight/highlight.iyi -o /usr/local/bin/guides-highlight \
 && iyi run negotiation_test.iyi
ENV GUIDES_HIGHLIGHTER=/usr/local/bin/guides-highlight
RUN guides examples --source . \
 && guides build --source . --out /site --commit "$(git rev-parse HEAD)" --compiler-version 0.22.0 \
 && guides check /site \
 && mkdir -p /runlibs && ldd /usr/local/bin/guides | awk '/=> \//{print $3}' | xargs -r -I{} cp -L {} /runlibs/

FROM ubuntu:24.04
RUN useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin guides
COPY --from=build /usr/local/bin/guides /usr/local/bin/guides
COPY --from=build /runlibs /usr/lib/guides-libs
COPY --from=build /site /site
ENV LD_LIBRARY_PATH=/usr/lib/guides-libs
USER 10001
ENV PORT=8080
EXPOSE 8080
CMD ["sh", "-c", "exec guides serve /site --port ${PORT}"]
