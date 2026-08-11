/**
 * 测试 Docker 容器中运行的 LangGraph Agent
 * 用法: node src/test-chat/test-docker-agent.js
 */
const { Client } = await import("@langchain/langgraph-sdk");

const API_URL = process.env["AGENT_API_URL"] || "http://localhost:8000";

console.log(`🔗 连接 Agent API: ${API_URL}\n`);

const client = new Client({ apiUrl: API_URL });

// ============================================
// 测试 1: 基础连通性
// ============================================
async function testHealth() {
  console.log("📋 测试 1: API 连通性");
  try {
    const res = await fetch(`${API_URL}/ok`);
    const text = await res.text();
    console.log(`   ✅ API 状态: ${text}\n`);
  } catch (e) {
    console.error(`   ❌ API 不可用: ${e.message}\n`);
    process.exit(1);
  }
}

// ============================================
// 测试 2: 创建会话 + 单轮对话
// ============================================
async function testSingleChat() {
  console.log("📋 测试 2: 单轮对话（无工具调用）");
  const question = "你好，你能做什么？";

  try {
    const streamResponse = client.runs.stream(null, "agent", {
      input: {
        messages: [{ role: "user", content: question }],
      },
      streamMode: "messages-tuple",
    });

    process.stdout.write(`   🤔 问: ${question}\n   💬 答: `);
    let fullContent = "";
    for await (const chunk of streamResponse) {
      if (chunk.event === "messages" && chunk.data?.[0]?.content) {
        const content = chunk.data[0].content;
        if (typeof content === "string") {
          fullContent += content;
          process.stdout.write(content);
        } else if (Array.isArray(content)) {
          const text = content.map(({ text }) => text).join("");
          fullContent += text;
          process.stdout.write(text);
        }
      }
    }
    console.log("\n   ✅ 单轮对话成功\n");
    return fullContent;
  } catch (e) {
    console.error(`\n   ❌ 单轮对话失败: ${e.message}\n`);
    return null;
  }
}

// ============================================
// 测试 3: 工具调用（搜索组件文档）
// ============================================
async function testToolCall() {
  console.log("📋 测试 3: 工具调用（搜索组件文档）");
  const question = "如何使用 TableContainer 组件？";

  try {
    const streamResponse = client.runs.stream(null, "agent", {
      input: {
        messages: [{ role: "user", content: question }],
      },
      streamMode: "messages-tuple",
    });

    process.stdout.write(`   🤔 问: ${question}\n   💬 答: `);
    let fullContent = "";
    for await (const chunk of streamResponse) {
      if (chunk.event === "messages" && chunk.data?.[0]?.content) {
        const content = chunk.data[0].content;
        if (typeof content === "string") {
          fullContent += content;
          process.stdout.write(content);
        } else if (Array.isArray(content)) {
          const text = content.map(({ text }) => text).join("");
          fullContent += text;
          process.stdout.write(text);
        }
      }
    }
    console.log("\n   ✅ 工具调用成功\n");
    return fullContent;
  } catch (e) {
    console.error(`\n   ❌ 工具调用失败: ${e.message}\n`);
    return null;
  }
}

// ============================================
// 测试 4: 多轮对话（使用 Thread）
// ============================================
async function testMultiTurn() {
  console.log("📋 测试 4: 多轮对话（Thread 持久化）");

  try {
    // 创建 Thread
    const thread = await client.threads.create();
    console.log(`   📝 创建 Thread: ${thread.thread_id}`);

    // 第一轮
    const q1 = "公司内部有哪些组件库？";
    process.stdout.write(`   🤔 问: ${q1}\n   💬 答: `);

    let stream1 = client.runs.stream(thread.thread_id, "agent", {
      input: {
        messages: [{ role: "user", content: q1 }],
      },
      streamMode: "messages-tuple",
    });

    let answer1 = "";
    for await (const chunk of stream1) {
      if (chunk.event === "messages" && chunk.data?.[0]?.content) {
        const content = chunk.data[0].content;
        const text =
          typeof content === "string"
            ? content
            : Array.isArray(content)
              ? content.map(({ text }) => text).join("")
              : "";
        answer1 += text;
        process.stdout.write(text);
      }
    }
    console.log();

    // 第二轮（追问，测试上下文记忆）
    const q2 = "给我介绍一下 TableContainer 的用法";
    process.stdout.write(`   🤔 追问: ${q2}\n   💬 答: `);

    let stream2 = client.runs.stream(thread.thread_id, "agent", {
      input: {
        messages: [{ role: "user", content: q2 }],
      },
      streamMode: "messages-tuple",
    });

    let answer2 = "";
    for await (const chunk of stream2) {
      if (chunk.event === "messages" && chunk.data?.[0]?.content) {
        const content = chunk.data[0].content;
        const text =
          typeof content === "string"
            ? content
            : Array.isArray(content)
              ? content.map(({ text }) => text).join("")
              : "";
        answer2 += text;
        process.stdout.write(text);
      }
    }
    console.log(`\n   ✅ 多轮对话成功\n`);
  } catch (e) {
    console.error(`\n   ❌ 多轮对话失败: ${e.message}\n`);
  }
}

// ============================================
// 运行所有测试
// ============================================
async function main() {
  console.log("═══════════════════════════════════════════");
  console.log("  LangGraph Agent Docker 部署测试");
  console.log("═══════════════════════════════════════════\n");

  await testHealth();
  await testSingleChat();
  await testToolCall();
  await testMultiTurn();

  console.log("═══════════════════════════════════════════");
  console.log("  🎉 所有测试完成！");
  console.log("═══════════════════════════════════════════");
}

main().catch(console.error);
