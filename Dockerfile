FROM oven/bun:1.3.6
WORKDIR /app
COPY package.json ./
RUN bun install --production
COPY index.ts ./
ENV NODE_ENV=production
EXPOSE 3000
CMD ["bun", "run", "start"]
