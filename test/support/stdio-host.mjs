import "./isolation.mjs";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createStudioMcpServer } from "../../server/index.mjs";
import { recordingBridge } from "./recording-bridge.mjs";

const server = createStudioMcpServer(recordingBridge());
await server.connect(new StdioServerTransport());
