# Wayfarer Lite React UI

Use the [project Docker Compose instructions](../README.md) to start the frontend, Python API and PostgreSQL together.

From the project root:

```sh
docker compose up --build -d --wait
docker compose exec -T frontend npm run test
docker compose exec -T frontend npm run build
docker compose exec -T frontend npm run lint
```

Open http://localhost:5173. React Router supports direct links to the planner, API Explorer, Knowledge Base topics and assessment. The Vite proxy keeps API and Swagger requests on the same origin. No database credentials are sent to the UI.
