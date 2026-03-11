# Stage 1: Build admin UI
FROM node:22-slim AS admin-builder

WORKDIR /app/admin-ui

COPY admin-ui/package.json ./
RUN npm install

COPY admin-ui/ ./
RUN npm run build
# Vite builds to ../src/admin/static/ which is /app/src/admin/static/

# Stage 2: Build sidecar TypeScript
FROM node:22-slim AS builder

WORKDIR /app

COPY package.json yarn.lock* package-lock.json* ./
RUN npm install --production=false

COPY tsconfig.json ./
COPY src/ ./src/

RUN npx tsc

# Stage 3: Production
FROM node:22-slim

WORKDIR /app

COPY package.json yarn.lock* package-lock.json* ./
RUN npm install --production && npm cache clean --force

COPY --from=builder /app/dist ./dist

# Copy admin UI static assets into dist/admin/static
COPY --from=admin-builder /app/src/admin/static ./dist/admin/static

# Copy tracking script (plain JS, not compiled by tsc)
COPY src/tracking/trh-tracking.js ./dist/tracking/trh-tracking.js

EXPOSE 3001

CMD ["node", "dist/main.js"]
