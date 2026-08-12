/**
 * MCP Server（SSE 模式）— 部署到服务器上，本地 VS Code 零依赖连接。
 *
 * 工作流：
 *   Copilot Chat  ──MCP(SSE/HTTP)──▶  本脚本（服务器上）──▶  LangGraph Agent
 *
 * 本地 VS Code 只需在 mcp.json 中配置 URL，无需 node_modules、无需源码。
 */
import express from "express";
import { Client } from "@langchain/langgraph-sdk";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { z } from "zod";

// ─── 配置 ─────────────────────────────────────────────────
const PORT = Number(process.env["MCP_PORT"] || 3001);
const API_URL = process.env["LANGGRAPH_API_URL"] || "http://localhost:8000";
const ASSISTANT_ID = process.env["LANGGRAPH_ASSISTANT_ID"] || "agent";

// ─── LangGraph SDK 客户端 ──────────────────────────────────
const client = new Client({ apiUrl: API_URL });

// ─── MCP Server 实例 ───────────────────────────────────────
const server = new McpServer({
  name: "component-docs-agent",
  version: "1.0.0",
});

// ─── 注册工具：查询组件库文档 ─────────────────────────────────
server.tool(
  "search_component_docs",
  "搜索公司内部 Vue 2 组件库文档（@lw/common 和 @lw/bsm）。" +
    "当用户询问组件用法、属性、事件、插槽或需要组件代码示例时调用。" +
    "会自动进行语义检索并返回最相关的文档片段。",
  {
    query: z
      .string()
      .describe(
        "用户的原始问题，如 'TableContainer 怎么用' 或 'Tree 组件的事件'",
      ),
  },
  async ({ query }) => {
    try {
      const thread = await client.threads.create();

      const streamResponse = client.runs.stream(
        thread.thread_id,
        ASSISTANT_ID,
        {
          input: {
            messages: [{ role: "user", content: query }],
          },
          streamMode: "messages-tuple",
        },
      );

      let fullContent = "";
      for await (const chunk of streamResponse) {
        if (chunk.event === "messages" && chunk.data?.[0]?.content) {
          const content = chunk.data[0].content;
          if (typeof content === "string") {
            fullContent += content;
          } else if (Array.isArray(content)) {
            fullContent += content.map((c) => c.text || "").join("");
          }
        }
      }

      return {
        content: [
          {
            type: "text",
            text: fullContent || "（Agent 未返回内容）",
          },
        ],
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      return {
        content: [{ type: "text", text: `Agent 调用失败: ${msg}` }],
        isError: true,
      };
    }
  },
);

// ─── SSE Transport：用 express 提供 HTTP 端点 ────────────────
const app = express();
const transports = new Map();

// SSE 连接端点
app.get("/sse", async (req, res) => {
  const transport = new SSEServerTransport("/messages", res);
  transports.set(transport.sessionId, transport);
  await server.connect(transport);
});

// 消息接收端点
app.post("/messages", async (req, res) => {
  const transport = transports.get(req.query.sessionId);
  if (transport) {
    await transport.handlePostMessage(req, res);
  } else {
    res.status(404).json({ error: "Session not found" });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`[MCP SSE Server] 监听端口: ${PORT}`);
  console.log(`[MCP SSE Server] SSE 端点: http://0.0.0.0:${PORT}/sse`);
  console.log(`[MCP SSE Server] 连接 Agent: ${API_URL}`);
});
