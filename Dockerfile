# --- BVM Newsletter API (Node.js 22 / TypeScript) -------------------------
# Works on Render, Railway, Fly.io, or any Docker host.
FROM node:22-slim AS builder

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

COPY tsconfig.json server.ts ./
COPY lib ./lib
COPY models ./models
COPY routers ./routers

RUN npm run build

FROM node:22-slim AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/dist ./dist

EXPOSE 3000

CMD ["node", "dist/server.js"]
