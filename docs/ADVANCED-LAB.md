##### First MCP process lab {#advanced-lab-1}

Before starting the full travel application, run this database-free example from the chapter repository. Read `backend/foundations_lab.py` alongside `backend/test_foundations_lab.py`: one official-SDK server exposes a tool, a resource, and a prompt; a separate stdio client discovers and uses them.

```sh
docker compose -f compose.lab.yaml run --build --rm lab
docker compose -f compose.lab.yaml run --rm lab python -m pytest -q -p no:cacheprovider test_foundations_lab.py
```

Trace the arguments entering `estimate_trip`, the typed result leaving it, and the client consuming that result. Compare tool execution with resource reading and prompt retrieval. Change the trip duration to 0 and then 31: both invalid requests must produce an MCP error result rather than a valid estimate. Do not assume an SDK tool error always raises a Python exception.

Verification recorded three passing tests. This is a synthetic calculation with no booking, database, model, or network service. Stdio demonstrates process separation, not a security sandbox. Once this boundary is clear, continue to the chapter's full frontend/backend project.