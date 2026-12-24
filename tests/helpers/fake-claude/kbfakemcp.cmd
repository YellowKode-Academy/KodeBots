@echo off
rem Fake MCP server (stdio) for the connection tests.
setlocal
set "KB_NODE=node"
if defined KB_FAKE_NODE set "KB_NODE=%KB_FAKE_NODE%"
"%KB_NODE%" "%~dp0fake-mcp.mjs" %*
