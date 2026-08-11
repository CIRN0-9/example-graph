/**
 * MCP Server 桥接：让 VS Code GitHub Copilot 通过 MCP 协议调用 LangGraph Agent。
 *
 * 工作流：
 *   Copilot Chat  ──MCP(stdio)──▶  本脚本  ──HTTP──▶  LangGraph Agent (localhost:2024)
 *                                                       ↳ Ollama 向量化 → Qdrant 检索 → LLM 回答
 *
 * 配置方式：在 VS Code 的 MCP 设置中添加此脚本作为 MCP Server。
 * 详见同目录 README.md。
 */
import { Client } from "@langchain/langgraph-sdk";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

// ─── 配置 ─────────────────────────────────────────────────
const API_URL = process.env["LANGGRAPH_API_URL"] || "http://localhost:2024";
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
      // 创建临时 thread（无状态单轮对话）
      const thread = await client.threads.create();

      // 发送消息并等待完成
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

      // 收集完整回复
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

// ─── 启动 MCP Server（stdio 传输）──────────────────────────
const transport = new StdioServerTransport();
await server.connect(transport);

// eslint-disable-next-line no-console
console.error(`[MCP Bridge] 连接 LangGraph Agent: ${API_URL}`);
