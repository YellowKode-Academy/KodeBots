@echo off
rem Fake Claude Code for the API tests. Never calls a model.
setlocal
set "KB_NODE=node"
if defined KB_FAKE_NODE set "KB_NODE=%KB_FAKE_NODE%"
"%KB_NODE%" "%~dp0fake-claude.mjs" %*
