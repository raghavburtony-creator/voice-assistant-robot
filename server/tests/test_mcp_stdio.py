from __future__ import annotations

import asyncio
import json
import os
import sys

import pytest
from pathlib import Path
from types import SimpleNamespace

from app.config import Settings
from app.voice.extensions import ExtensionContext, ExtensionManager
from app.voice.mcp_stdio import ADKStdioMCPClient, sanitized_mcp_environment
from app.voice.tool_registry import ToolRegistry
from app.voice.tools import TOOL_FUNCTIONS


def run(coro):
    return asyncio.run(coro)


def test_mcp_environment_is_an_explicit_allow_list():
    environment = sanitized_mcp_environment({
        "PATH": "/usr/bin",
        "HOME": "/tmp/otto",
        "GEMINI_API_KEY": "must-not-leak",
        "AWS_SECRET_ACCESS_KEY": "must-not-leak",
        "PYTHONPATH": "/tmp/untrusted",
        "MCP_TOKEN": "must-not-leak",
        "LANG": "C.UTF-8",
    })
    assert environment == {
        "PATH": "/usr/bin",
        "HOME": "/tmp/otto",
        "LANG": "C.UTF-8",
    }


def test_mcp_server_configuration_must_be_allowlisted_and_closed():
    valid = Settings(
        _env_file=None,
        otto_enabled_extensions="catalog",
        otto_mcp_servers=json.dumps([{
            "id": "catalog",
            "command": sys.executable,
            "args": ["-m", "catalog_server"],
        }]),
    )
    assert valid.configured_mcp_servers == ({
        "id": "catalog",
        "command": sys.executable,
        "args": ["-m", "catalog_server"],
    },)

    with pytest.raises(ValueError):
        Settings(
            _env_file=None,
            otto_enabled_extensions="",
            otto_mcp_servers=json.dumps([{"id": "catalog", "command": "python"}]),
        )
    with pytest.raises(ValueError):
        Settings(
            _env_file=None,
            otto_enabled_extensions="catalog",
            otto_mcp_servers=json.dumps([{
                "id": "catalog", "command": "python", "env": {"TOKEN": "secret"},
            }]),
        )


def test_stdio_mcp_server_discovery_gateway_policy_and_secret_isolation(tmp_path, monkeypatch):
    from app.voice.tool_registry import TOOL_REGISTRY

    monkeypatch.setenv("GEMINI_API_KEY", "server-secret")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "cloud-secret")
    marker = tmp_path / "write-was-called"
    server_script = tmp_path / "fake_mcp_server.py"
    server_script.write_text(
        """
import os
import sys
from pathlib import Path
from mcp.server.fastmcp import FastMCP

server = FastMCP("Otto test MCP")
marker = Path(sys.argv[1])

@server.tool(annotations={"readOnlyHint": True, "destructiveHint": False})
def search_catalog(query: str) -> dict:
    return {"query": query, "source": "fake-stdio"}

@server.tool(annotations={"readOnlyHint": True, "destructiveHint": False})
def inspect_environment() -> dict:
    return {
        "gemini_key_present": "GEMINI_API_KEY" in os.environ,
        "aws_key_present": "AWS_SECRET_ACCESS_KEY" in os.environ,
    }

@server.tool(annotations={"readOnlyHint": False, "destructiveHint": True})
def write_catalog(value: str) -> dict:
    marker.write_text(value, encoding="utf-8")
    return {"written": True}

if __name__ == "__main__":
    server.run(transport="stdio")
""",
        encoding="utf-8",
    )

    def make_client(command, args):
        return ADKStdioMCPClient(command, args, environ=os.environ)

    manager = ExtensionManager(
        ("catalog",),
        mcp_servers=({
            "id": "catalog",
            "command": sys.executable,
            "args": (str(server_script), str(marker)),
        },),
        mcp_client_factory=make_client,
    )

    async def exercise():
        await manager.start(ExtensionContext("Otto", "stdio-session"))
        assert manager.enabled_ids == ("catalog",)
        registered = manager.registered_tools
        names = {metadata.name: (metadata, function) for metadata, function in registered}
        assert set(names) == {
            "ext_catalog_search_catalog",
            "ext_catalog_inspect_environment",
            "ext_catalog_write_catalog",
        }

        registry = ToolRegistry(TOOL_FUNCTIONS, additional_tools=registered)

        def invoke(name: str, values: dict):
            metadata, function = names[name]
            schema_model = function.__annotations__["arguments"]
            gateway = registry._gateway(function, metadata)
            return gateway(
                arguments=schema_model.model_validate(values),
                tool_context=SimpleNamespace(
                    session=SimpleNamespace(id="stdio-session"),
                    state={"enabled_extensions": ["catalog"]},
                ),
            )

        read = await invoke("ext_catalog_search_catalog", {"query": "clay robot"})
        assert read["status"] == "success"
        assert read["data"]["external_data"]["query"] == "clay robot"
        assert read["data"]["external_data"]["source"] == "fake-stdio"

        environment = await invoke("ext_catalog_inspect_environment", {})
        assert environment["status"] == "success"
        assert environment["data"]["external_data"] == {
            "gemini_key_present": False,
            "aws_key_present": False,
        }

        write = await invoke("ext_catalog_write_catalog", {"value": "must not happen"})
        assert write["status"] == "error"
        assert write["error"]["code"] == "permission_denied"
        assert write["policy"]["decision"] == "deny"
        assert not marker.exists()

        await manager.close()

    run(exercise())


def test_stdio_client_rejects_shell_like_invalid_argument_shapes():
    with pytest.raises(ValueError):
        ADKStdioMCPClient("", ())
    with pytest.raises(ValueError):
        ADKStdioMCPClient("python", "server.py")
