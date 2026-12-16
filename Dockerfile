# Website-only deployment: the 3D dress site, its admin panel and the booking server.
FROM node:22-slim AS build
WORKDIR /app
COPY web/package.json web/package-lock.json web/
RUN cd web && npm ci
COPY admin/package.json admin/package-lock.json admin/
RUN cd admin && npm ci
COPY web web
COPY admin admin
RUN cd web && npm run build && cd ../admin && npm run build

FROM node:22-slim
ENV NODE_ENV=production SITE_ONLY=1 DB_PATH=/data/app.db PORT=8080
WORKDIR /app
COPY server/package.json server/package-lock.json server/
RUN cd server && npm ci --omit=dev
COPY server/src server/src
COPY --from=build /app/web/dist web/dist
COPY --from=build /app/admin/dist admin/dist
WORKDIR /app/server
EXPOSE 8080
CMD ["node", "src/index.ts"]
