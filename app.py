#!/usr/bin/env python3
"""Cassette Studio — Unified mixtape mastering & J-Card cover studio."""

import sys

from mixtape.cli import run_cli
from mixtape.server import run_server


def main():
    if len(sys.argv) > 1:
        run_cli()
    else:
        run_server()


if __name__ == "__main__":
    try:
        main()
    except Exception:
        import traceback

        traceback.print_exc()
        input("\nCarrega Enter para fechar...")
