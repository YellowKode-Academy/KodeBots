@echo off
rem Fake npm: answers "npm view <pkg> version" without any network.
setlocal
set "KB_NODE=node"
if defined KB_FAKE_NODE set "KB_NODE=%KB_FAKE_NODE%"
"%KB_NODE%" "%~dp0fake-npm.mjs" %*
