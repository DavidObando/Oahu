#!/usr/bin/env python3
"""Smoke-test published Native AOT binaries.

Native AOT drops reflection, so code that only fails at runtime (JSON metadata,
minimal-API binding, MCP tool binding) must be exercised on the published
binary itself, not on the JIT build the unit tests use.

Usage: aot-smoke.py --cli <path/to/oahu-cli> [--app <path/to/Oahu>]
"""

import argparse
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request


def run(args, env, check=True):
    result = subprocess.run(args, env=env, capture_output=True, text=True, timeout=120)
    if check and result.returncode != 0:
        sys.exit(f"FAILED: {' '.join(args)} (exit {result.returncode})\n{result.stdout}\n{result.stderr}")
    return result


def cli_commands(cli, env, config_dir):
    print(run([cli, "--version"], env).stdout.strip())
    base = [cli, "--config-dir", config_dir]
    run(base + ["config", "set", "max-parallel-jobs", "2"], env)
    config = json.loads(run(base + ["config", "get", "--json"], env).stdout)
    assert config["max-parallel-jobs"] == 2, config
    run(base + ["queue", "add", "B000AOT001", "--json"], env)
    queue = json.loads(run(base + ["queue", "list", "--json"], env).stdout)
    assert any(item.get("asin") == "B000AOT001" for item in queue["items"]), queue
    run(base + ["queue", "remove", "B000AOT001"], env)
    json.loads(run(base + ["history", "list", "--json"], env).stdout)
    json.loads(run(base + ["doctor", "--json"], env, check=False).stdout)
    print("cli commands: ok")


def mcp(cli, env, config_dir):
    proc = subprocess.Popen(
        [cli, "--config-dir", config_dir, "serve", "--mcp"],
        env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
    )

    def call(message):
        proc.stdin.write(json.dumps(message) + "\n")
        proc.stdin.flush()
        if "id" in message:
            return json.loads(proc.stdout.readline())
        return None

    try:
        init = call({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
            "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "aot-smoke", "version": "1"}}})
        assert init["result"]["serverInfo"]["name"] == "oahu-cli", init
        call({"jsonrpc": "2.0", "method": "notifications/initialized"})
        tools = call({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})["result"]["tools"]
        assert len(tools) >= 10, tools
        for i, (name, arguments) in enumerate([("queue_list", {}), ("config_get", {"key": "MaxParallelJobs"}), ("library_list", {"limit": 1})]):
            result = call({"jsonrpc": "2.0", "id": 10 + i, "method": "tools/call", "params": {"name": name, "arguments": arguments}})["result"]
            assert not result.get("isError"), (name, result)
            json.loads(result["content"][0]["text"])
    finally:
        proc.stdin.close()
        proc.wait(timeout=30)
    print(f"mcp: ok ({len(tools)} tools)")


def http(cli, env, config_dir):
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    token = run([cli, "--config-dir", config_dir, "serve", "token", "show"], env).stdout.strip()
    proc = subprocess.Popen(
        [cli, "--config-dir", config_dir, "serve", "--http", "--port", str(port)],
        env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
    )

    def request(method, path, body=None):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=data, method=method, headers={
            "Authorization": f"Bearer {token}", "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=10) as response:
            return json.loads(response.read())

    try:
        for _ in range(100):
            try:
                with socket.create_connection(("127.0.0.1", port), timeout=0.2):
                    break
            except OSError:
                time.sleep(0.1)
        assert "items" in request("GET", "/v1/queue")
        assert "items" in request("GET", "/v1/library")
        assert "items" in request("GET", "/v1/history?limit=1")
        assert request("PUT", "/v1/config/MaxParallelJobs", {"value": "3"})["value"] == 3
        assert request("POST", "/v1/queue", {"asins": ["B000AOT002"]})["added"] == ["B000AOT002"]
        assert request("DELETE", "/v1/queue/B000AOT002")["removed"] == ["B000AOT002"]
    finally:
        proc.terminate()
        try:
            output = proc.communicate(timeout=30)[0]
        except subprocess.TimeoutExpired:
            proc.kill()
            output = proc.communicate()[0]
    if "Exception" in output:
        sys.exit("FAILED: the HTTP server logged an exception\n" + output)
    print("http: ok")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cli", required=True)
    parser.add_argument("--app")
    args = parser.parse_args()

    env = dict(os.environ, OAHU_NO_TUI="1", NO_COLOR="1")
    config_dir = tempfile.mkdtemp(prefix="oahu-aot-smoke-")
    try:
        cli_commands(args.cli, env, config_dir)
        mcp(args.cli, env, config_dir)
        http(args.cli, env, config_dir)
        if args.app:
            run([args.app, "--smoke-test"], env)
            print("desktop smoke test: ok")
    finally:
        shutil.rmtree(config_dir, ignore_errors=True)
    print("AOT smoke test passed")


if __name__ == "__main__":
    main()
