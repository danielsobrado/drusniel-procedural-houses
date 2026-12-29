import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';

/**
 * Calls the server from a shell: node tools/lab-mcp/try.mjs lab_picture '{"name":"tavern","design":"house-tavern"}' [tool json]...
 * Without anything it lists the tools.
 */
const calls = process.argv.slice(2);
const client = new Client({ name: 'try', version: '1' });
await client.connect(new StdioClientTransport({ command: process.execPath, env: Object.fromEntries(Object.entries(process.env).filter(([key]) => ['LAB_BROWSER','LAB_EXECUTABLE','PATH','HOME','USERPROFILE','SystemRoot','TEMP','TMP'].includes(key))), args: [fileURLToPath(new URL('server.mjs', import.meta.url))], stderr: 'inherit' }));
try {
  if (calls.length === 0) for (const { name, description } of (await client.listTools()).tools) console.log(`${name}: ${description}`);
  for (let i = 0; i < calls.length; i += 2) {
    const start = performance.now();
    const { content, isError } = await client.callTool({ name: calls[i], arguments: JSON.parse(calls[i + 1] ?? '{}') }, undefined, { timeout: 240_000 });
    for (const { type, text } of content) if (type === 'text') console.log(`${isError ? 'FAILED ' : ''}${calls[i]} ${Math.round(performance.now() - start)} ms: ${text}`);
    if (isError) process.exitCode = 1;
  }
} finally {
  await client.close();
}
