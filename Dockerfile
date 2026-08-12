# ============================================================
# LangGraph Agent - Docker Image
# 基于 LangGraph 官方 API Server 镜像
# ============================================================
FROM node:20-slim AS base

RUN apt-get update && apt-get install -y --no-install-recommends \
  python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# ---- 依赖安装阶段 ----
FROM base AS deps

# 可选代理：通过 build arg 传入，不传则不走代理
# 本地开发（有 Clash）：docker compose build --build-arg HTTP_PROXY=http://host.docker.internal:7890
# 服务器部署：无需传参，自动直连
ARG HTTP_PROXY=""
ARG HTTPS_PROXY=""
ENV HTTP_PROXY=${HTTP_PROXY}
ENV HTTPS_PROXY=${HTTPS_PROXY}
ENV NO_PROXY=localhost,127.0.0.1

COPY package.json yarn.lock ./
COPY .npmrc ./

# 如果默认 registry 慢，可以用淘宝镜像加速
# RUN yarn config set registry https://registry.npmmirror.com

RUN yarn install --frozen-lockfile --production=false

# 清除代理，避免影响后续阶段
ENV HTTP_PROXY=
ENV HTTPS_PROXY=

# ---- 构建阶段 ----
FROM base AS builder

COPY --from=deps /app/node_modules ./node_modules
COPY . .

RUN yarn build

# ---- 运行阶段 ----
FROM node:20-slim AS runner

WORKDIR /app

# 只拷贝运行所需文件
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./
COPY --from=builder /app/langgraph.json ./

# 将 langgraph.json 中的 .ts 源码路径改为编译后的 .js 路径
RUN sed -i 's|./src/agent/graph.ts|./dist/agent/graph.js|g' langgraph.json
COPY --from=builder /app/data ./data
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/src/mcp-bridge ./src/mcp-bridge

ENV NODE_ENV=production

EXPOSE 8000

# 使用 langgraph dev 模式启动 API server（容器内无 Docker，不能用 up）
CMD ["npx", "@langchain/langgraph-cli", "dev", "--host", "0.0.0.0", "--port", "8000", "--no-browser"]
