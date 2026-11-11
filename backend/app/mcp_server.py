import argparse
import os

from .domain import TravelDomain
from .reference_mcp import build_server as reference_server
from .store import Store
from .travel_mcp import build_server as travel_server


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--provider", choices=["travel", "reference"], required=True)
    parser.add_argument("--actor", required=True)
    parser.add_argument("--workspace", required=True)
    parser.add_argument("--trace", required=True)
    args = parser.parse_args()
    domain = TravelDomain(Store(os.environ["DATABASE_URL"]), args.actor, args.workspace, args.trace)
    factory = {"travel": travel_server, "reference": reference_server}[args.provider]
    factory(domain).run(transport="stdio")


if __name__ == "__main__":
    main()
