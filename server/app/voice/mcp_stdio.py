"""ADK stdio transport for deployment-configured MCP servers.

This adapter is the only extension-layer module that imports ADK's MCP toolset.
It gives child processes a deliberately small environment and keeps process
creation out of the extension contract and policy modules.
"""
from __future__ import annotations

import os
from collections.abc import Mapping, Sequence
from typing import Any

from google.adk.tools.mcp_tool import McpToolset, StdioConnectionParams
from mcp import StdioServerParameters


# MCP servers are installed by the host and are not given the application
# environment wholesale. In particular, API keys, cloud credentials, OTTO_*
# settings, Python import paths and proxy credentials are not forwarded.
CHILD_ENV_ALLOWLIST = frozenset({
    "PATH",
    "HOME",
    "USER",
    "LOGNAME",
    "TMPDIR",
    "TMP",
    "TEMP",
    "LANG",
    "LC_ALL",
    "LC_CTYPE",
    "SYSTEMROOT",
    "WINDIR",
    "APPDATA",
    "LOCALAPPDATA",
    "USERPROFILE",
})


def sanitized_mcp_environment(
    environ: Mapping[str, str] | None = None,
) -> dict[str, str]:
    """Return only ordinary process/runtime variables needed to launch a server."""
    source = os.environ if environ is None else environ
    return {
        key: value
        for key, value in source.items()
        if key in CHILD_ENV_ALLOWLIST and isinstance(value, str) and "\x00" not in value
    }


class ADKStdioMCPClient:
    """Adapt ADK's McpToolset lifecycle to Otto's narrow MCP client contract."""

    def __init__(
        self,
        command: str,
        args: Sequence[str] = (),
        *,
        environ: Mapping[str, str] | None = None,
    ) -> None:
        if not isinstance(command, str) or not command or "\x00" in command:
            raise ValueError("MCP command must be a non-empty executable path")
        if isinstance(args, (str, bytes, bytearray)) or any(
            not isinstance(arg, str) or "\x00" in arg for arg in args
        ):
            raise ValueError("MCP arguments must be a list of strings")

        server_params = StdioServerParameters(
            command=command,
            args=list(args),
            env=sanitized_mcp_environment(environ),
        )
        self._toolset = McpToolset(
            connection_params=StdioConnectionParams(
                server_params=server_params,
                timeout=5,
            ),
        )
        self._tools: dict[str, Any] = {}

    async def list_tools(self) -> object:
        tools = await self._toolset.get_tools()
        self._tools = {}
        remote_tools = []
        for tool in tools:
            name = getattr(tool, "name", None)
            raw_tool = getattr(tool, "raw_mcp_tool", None)
            if isinstance(name, str) and raw_tool is not None:
                self._tools[name] = tool
                remote_tools.append(raw_tool)
        # ADK owns the MCP transport and tool execution; expose its public raw-tool
        # accessor to the extension adapter for bounded schema/risk checks.
        return {"tools": remote_tools}

    async def call_tool(self, name: str, arguments: dict[str, Any]) -> object:
        tool = self._tools.get(name)
        if tool is None:
            raise ValueError("MCP tool was not discovered for this session")
        return await tool.run_async(args=arguments, tool_context=None)

    async def close(self) -> None:
        await self._toolset.close()
