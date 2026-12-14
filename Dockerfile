# The shop plus the small order server (server/server.mjs) in one image.

# Build the shop once on the build machine's own platform; the output is the same for every target.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Served from the root of the server, not from /plotter-web-shop/ like on GitHub Pages.
RUN BASE_PATH=/ npm run build

FROM node:22-alpine
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY server/server.mjs ./server/server.mjs
# Orders live in /data; owned by the unprivileged node user so a fresh volume is writable.
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/api/health || exit 1
CMD ["node", "server/server.mjs"]
