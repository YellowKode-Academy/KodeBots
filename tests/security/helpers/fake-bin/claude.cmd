@echo off
rem Stand-in for Claude Code in the security tests. Never calls a model.
setlocal
"%KB_SEC_NODE%" "%~dp0fake-claude.mjs" %*
