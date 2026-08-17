FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 draftline
COPY --from=builder --chown=draftline:nodejs /app/.next/standalone ./
COPY --from=builder --chown=draftline:nodejs /app/.next/static ./.next/static
RUN mkdir -p /app/data && chown -R draftline:nodejs /app/data
USER draftline
EXPOSE 3000
CMD ["node", "server.js"]
