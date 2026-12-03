FROM oven/bun:1
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
ENV HOST=0.0.0.0
ENV PORT=8787
EXPOSE 8787
CMD ["bun", "run", "start:api"]
