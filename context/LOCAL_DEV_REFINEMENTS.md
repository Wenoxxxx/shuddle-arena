# Local Development Refinements

The main local setup problem is inconsistent MongoDB instructions. The setup guide uses a `shuddle-arena-db` folder, while the backend's connection error tells you to use `.local/mongo`. The guide also has a `mongod` command block with a standalone `or` line, which PowerShell will not treat as a choice. These differences make it easy to start MongoDB with the wrong setup.

## Recommended changes

1. **Choose one canonical database setup.** Document one data directory, port (`27018`), and replica set name (`rs0`), then make the backend error message match. MongoDB needs the replica set because the API uses transactions.
2. **Reduce startup steps.** Add a convenient local command to start the database, API, and app in the right order, or use Docker Compose for MongoDB if Docker Desktop is already part of the workflow. Keep the manual setup as a fallback.
3. **Use the health check as the startup gate.** Verify `http://localhost:4000/api/health` returns `ok` before starting the frontend. The app proxies `/api` to port `4000` and already warns when it cannot reach the backend.
4. **Make setup instructions consistent.** The guide describes four terminals initially and three for later runs. Consolidate those into one first-run path and one subsequent-run path, using valid PowerShell commands.
5. **Keep the current stack.** The server already has Mongoose models, Express routes, and controllers. Another database or framework is not needed to solve local startup friction.

## Quick startup diagnosis

Check MongoDB first:

```powershell
mongosh "mongodb://127.0.0.1:27018/?replicaSet=rs0" --quiet --eval "rs.status().ok"
```

Then start the server and verify `http://localhost:4000/api/health`. Start the frontend only after the API reports healthy.

## Files to align

- `context/LOCAL_SETUP.md`: choose one MongoDB data directory and make the first-run and subsequent-run instructions consistent.
- `server/src/index.js`: make the MongoDB connection error describe the same data directory and startup command as the guide.
- `app/vite.config.js`: preserve the current API proxy and use its warning to point users toward the backend startup step.

The package scripts and lockfiles should be checked before choosing how to add a startup shortcut.
