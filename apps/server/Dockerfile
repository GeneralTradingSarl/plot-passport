# Build from the repository root: docker build -f apps/server/Dockerfile -t plot-passport-server .
FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY packages/engine ./packages/engine
COPY apps/server ./apps/server
RUN npm install --omit=dev --workspace apps/server --workspace packages/engine --no-audit --no-fund
ENV PORT=8787 DATA_DIR=/data NODE_ENV=production
VOLUME /data
EXPOSE 8787
USER node
CMD ["node", "--disable-warning=ExperimentalWarning", "apps/server/src/server.js"]
