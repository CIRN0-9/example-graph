# LangGraph Agent Docker 部署指南

## 架构概览

```
┌─────────────────────────────────────────────────┐
│  Docker Compose                                 │
│                                                 │
│  ┌──────────────┐    ┌──────────────┐           │
│  │              │    │              │           │
│  │  langgraph   │───▶│   qdrant     │           │
│  │  -api        │    │   (向量DB)    │           │
│  │  :8000       │    │   :6333      │           │
│  │              │    └──────────────┘           │
│  └──────┬───────┘                               │
│         │                                       │
└─────────┼───────────────────────────────────────┘
          │
          ▼
  ┌──────────────┐    ┌──────────────┐
  │  Anthropic   │    │   Ollama     │
  │  API (代理)   │    │  (Embedding) │
  │              │    │  :11434      │
  └──────────────┘    └──────────────┘
```

## 前置条件

- Docker & Docker Compose 已安装
- Ollama 已运行（用于 embedding，可部署在宿主机或另一台服务器）
- Anthropic API Token 已获取

## 快速开始

### 1. 准备环境变量

```bash
cp .env.docker.example .env.docker
# 编辑 .env.docker，填入实际的 API Key 和服务地址
```

### 2. 准备向量数据

首次部署需要先将组件文档向量化并写入 Qdrant：

```bash
# 先单独启动 Qdrant
docker compose up qdrant -d

# 等待 Qdrant 就绪后，在本地执行数据导入
# （需要本地有 Node.js 和 Ollama 环境）
yarn collect:component-docs
yarn split:component-docs
yarn embed:component-docs

# 注意：导入向量时 QDRANT_URL 需要指向 localhost:6333
QDRANT_URL=http://localhost:6333 yarn upsert:component-docs
```

### 3. 构建并启动所有服务

```bash
docker compose up -d --build
```

### 4. 验证服务

```bash
# 检查服务状态
docker compose ps

# 查看日志
docker compose logs -f langgraph-api

# 测试 API
curl http://localhost:8000/ok
```

## API 使用

### 创建会话（Thread）

```bash
curl -X POST http://localhost:8000/threads \
  -H "Content-Type: application/json" \
  -d '{}'
```

### 发送消息

```bash
# 替换 <thread_id> 为上一步返回的 thread_id
curl -X POST "http://localhost:8000/threads/<thread_id>/runs" \
  -H "Content-Type: application/json" \
  -d '{
    "assistant_id": "agent",
    "input": {
      "messages": [
        {
          "role": "user",
          "content": "如何使用 TableContainer 组件？"
        }
      ]
    }
  }'
```

### 流式响应（SSE）

```bash
curl -N -X POST "http://localhost:8000/threads/<thread_id>/runs/stream" \
  -H "Content-Type: application/json" \
  -d '{
    "assistant_id": "agent",
    "input": {
      "messages": [
        {
          "role": "user",
          "content": "如何使用 TableContainer 组件？"
        }
      ]
    }
  }'
```

### 使用 SDK 调用（推荐）

```typescript
import { Client } from "@langchain/langgraph-sdk";

const client = new Client({
  apiUrl: "http://your-server:8000",
});

// 创建会话
const thread = await client.threads.create();

// 流式调用
const stream = client.runs.stream(thread.thread_id, "agent", {
  input: {
    messages: [
      { role: "user", content: "如何使用 TableContainer 组件？" },
    ],
  },
  streamMode: "messages",
});

for await (const chunk of stream) {
  process.stdout.write(chunk.data || "");
}
```

## 常用运维命令

```bash
# 停止所有服务
docker compose down

# 重启 API 服务
docker compose restart langgraph-api

# 查看实时日志
docker compose logs -f langgraph-api

# 重新构建（代码更新后）
docker compose up -d --build langgraph-api

# 清除所有数据（危险！会删除向量数据和对话记录）
docker compose down -v
```

## 注意事项

1. **Ollama 地址**：如果 Ollama 运行在宿主机上，Docker 容器内使用 `host.docker.internal` 访问
2. **Qdrant 数据**：向量数据持久化在 Docker Volume `qdrant-storage` 中，不会因容器重启丢失
3. **对话状态**：LangGraph checkpointer 数据持久化在 `langgraph-checkpoint` Volume 中
4. **数据更新**：组件文档更新后，需要重新执行向量化脚本并重启服务
