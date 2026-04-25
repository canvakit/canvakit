FROM node:24.5.0-alpine AS runner
WORKDIR /app
RUN apk --no-cache add curl ca-certificates
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 canvakit
COPY --chown=canvakit:nodejs . .
USER canvakit
WORKDIR /app/apps/canvakit/web
ENV NODE_ENV=production
ENV NODE_OPTIONS="--use-system-ca"
ENV ENVIRONMENT=production
ENV HOSTNAME=0.0.0.0
ENV PORT=8080
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=10s --start-period=120s --retries=5 \
  CMD curl -f http://localhost:${PORT:-8080}/ || exit 1
CMD ["sh", "-c", "PORT=${PORT:-8080} npx next start -p ${PORT:-8080}"]
