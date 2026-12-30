# syntax=docker/dockerfile:1

# Where and When in a container, for Intel and AMD (amd64) and ARM (arm64) machines. README.md says how to run it.
# Everything is put together on the machine that builds the image, whatever machine it is for, so one computer can build both.

FROM --platform=$BUILDPLATFORM node:24-trixie-slim AS pages
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY vite.config.ts ./
COPY client client
COPY shared shared
RUN npm run build

# What the server needs from npm, for the machine that will run it. The photo model's runtime brings its programs for every
# kind of computer, and only this one's stay. Its install script would add 300 MB for NVIDIA cards, so scripts are off.
FROM --platform=$BUILDPLATFORM node:24-trixie-slim AS packages
ARG TARGETARCH
WORKDIR /app
COPY package.json package-lock.json ./
RUN cpu=$(echo "$TARGETARCH" | sed s/amd64/x64/) \
 && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --os=linux --libc=glibc --cpu="$cpu" \
 && find node_modules/onnxruntime-node/bin -mindepth 3 -maxdepth 3 ! -path "*/linux/$cpu" -exec rm -r {} +

# The photo model (89 MB), so nothing has to be downloaded later. server/photos/model.ts says which file it is, and checks it.
FROM --platform=$BUILDPLATFORM node:24-trixie-slim AS model
WORKDIR /app
COPY package.json ./
COPY server/photos/model.ts server/photos/helper.ts server/photos/
RUN node -e "import('./server/photos/model.ts').then(async ({ PictureModel }) => { const model = new PictureModel('models'); await model.prepare(); process.exit(model.state === 'missing' ? 1 : 0); })"

FROM node:24-trixie-slim
ARG VERSION=dev
LABEL org.opencontainers.image.title="Where and When" \
      org.opencontainers.image.description="A TV game show made from your own Immich photos" \
      org.opencontainers.image.licenses="PolyForm-Noncommercial-1.0.0" \
      org.opencontainers.image.version="$VERSION"
WORKDIR /app
COPY --from=model /app/models models
COPY --from=packages /app/node_modules node_modules
COPY package.json ./
COPY LICENSE THIRD-PARTY.md ./
COPY assets assets
# Three of the made-up photos are drawn from the pictures the pages use.
COPY client/public/sample client/public/sample
COPY shared shared
COPY scripts/library-password.ts scripts/
COPY server server
COPY --from=pages /app/dist dist
COPY docker/start.sh /usr/local/bin/start
# Everything the game keeps. docker/start.sh gives the folder to the ordinary user the game runs as.
VOLUME /data
ENV NODE_ENV=production DATA_DIR=/data MODELS_DIR=/app/models IN_CONTAINER=yes
EXPOSE 4790
HEALTHCHECK --start-period=60s --start-interval=1s --interval=30s --timeout=5s \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT || 4790}/api/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["start"]
CMD ["node", "server/main.ts"]
