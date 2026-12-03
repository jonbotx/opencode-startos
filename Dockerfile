FROM ghcr.io/astral-sh/uv:0.13.12@sha256:9a080616fc96583cc7014041433121eec66b0e00d255a25b4d9ba81397716fbb AS uv

FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0

ARG TARGETARCH
ARG OPENCODE_VERSION=2.4.1
ARG OPENCODE_SHA256_AMD64=9ddd18e3faf64eaeccf6a0fcbc96a5c7a14520ae5fd5b61e5be51d894f478b47
ARG OPENCODE_SHA256_ARM64=cb28cf94541aeb62a4b2ea5997a99b5dd6bae595a772f36fbe279299f2032a4f

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    bash build-essential ca-certificates curl file git git-lfs jq less \
    nodejs npm openssh-client pipx procps python3 python3-pip python3-venv \
    ripgrep unzip wget xz-utils zip \
  && rm -rf /var/lib/apt/lists/*

RUN set -eu; \
  case "$TARGETARCH" in \
    amd64) asset=linux-x64; sha="$OPENCODE_SHA256_AMD64" ;; \
    arm64) asset=linux-arm64; sha="$OPENCODE_SHA256_ARM64" ;; \
    *) echo "unsupported architecture: $TARGETARCH" >&2; exit 1 ;; \
  esac; \
  curl -fsSL -o /tmp/opencode.tar.gz \
    "https://github.com/anomalyco/opencode/releases/download/v${OPENCODE_VERSION}/opencode-${asset}.tar.gz"; \
  echo "$sha  /tmp/opencode.tar.gz" | sha256sum -c -; \
  tar -xzf /tmp/opencode.tar.gz -C /usr/local/bin opencode; \
  rm /tmp/opencode.tar.gz; \
  opencode --version

COPY --from=uv /uv /uvx /usr/local/bin/

# Releases up to 2.4.1:2 ran as root with this volume at /root; the symlink keeps
# the absolute paths their sessions and projects recorded resolving.
RUN useradd --create-home --uid 1000 --shell /bin/bash opencode \
  && rm -rf /root \
  && ln -s /home/opencode /root

ENV HOME=/home/opencode \
  PATH=/home/opencode/.local/bin:/home/opencode/.cargo/bin:/home/opencode/go/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
  NPM_CONFIG_PREFIX=/home/opencode/.local \
  PIP_BREAK_SYSTEM_PACKAGES=1 \
  UV_TOOL_BIN_DIR=/home/opencode/.local/bin

COPY docker/profile.sh /etc/profile.d/opencode.sh
COPY docker/ssh_config /etc/ssh/ssh_config.d/opencode.conf

USER opencode
# The image's workdir is the cwd of every command run in this image, and `main`
# is mounted over the whole home directory, so a workdir below `~` (such as
# `~/projects`) does not exist until the package creates it — and a command
# whose cwd is missing cannot start at all, not even the mkdir that would create
# it. Keep the workdir at the home directory itself and give the daemon
# `cwd: ~/projects` in `main.ts` instead.
WORKDIR /home/opencode
ENTRYPOINT ["opencode"]
