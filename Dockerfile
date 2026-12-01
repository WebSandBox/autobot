FROM node:22-alpine

RUN apk add --no-cache docker-cli git
WORKDIR /app
COPY package.json ./package.json
COPY server ./server
COPY index.html ./index.html
RUN mkdir -p /data /var/lib/agent-workspaces
ENV NODE_ENV=production
ENV PORT=8787
EXPOSE 8787
USER node
CMD ["node", "server/index.mjs"]
