# Game server image (Socket.io process). The Next.js frontend deploys to
# Vercel separately.
FROM node:22-bookworm-slim

WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY tsconfig.json ./
COPY src ./src

ENV GAME_SERVER_PORT=3001
EXPOSE 3001

USER node

CMD ["npx", "tsx", "src/server/index.ts"]
