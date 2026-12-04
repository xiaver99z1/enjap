FROM node:22-alpine

# Install minimal dev tooling without sudo or privilege-escalation binaries
RUN apk add --no-cache \
    bash \
    coreutils \
    curl \
    git \
    jq \
    python3 \
    && corepack enable \
    && corepack prepare pnpm@10.6.5 --activate

# Create unprivileged sandbox user
RUN addgroup -g 1001 -S sandbox \
    && adduser -u 1001 -S sandbox -G sandbox -h /home/sandbox -s /bin/bash

# Install destructive-command wrappers ahead of /bin in PATH
RUN mkdir -p /usr/local/sandbox-bin /workspace \
    && chown -R sandbox:sandbox /workspace /home/sandbox

COPY docker/sandbox/safe-rm.sh /usr/local/sandbox-bin/rm
RUN chmod 0755 /usr/local/sandbox-bin/rm \
    && ln -s /usr/local/sandbox-bin/rm /usr/local/sandbox-bin/rmdir \
    && ln -s /usr/local/sandbox-bin/rm /usr/local/sandbox-bin/unlink \
    && printf '#!/bin/sh\necho "[sandbox-guard] shred is disabled inside sandbox" >&2\nexit 1\n' > /usr/local/sandbox-bin/shred \
    && chmod 0755 /usr/local/sandbox-bin/shred

ENV PATH="/usr/local/sandbox-bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
ENV HOME="/home/sandbox"
ENV PNPM_HOME="/home/sandbox/.local/share/pnpm"

WORKDIR /workspace
USER sandbox

EXPOSE 3000

CMD ["sleep", "infinity"]
