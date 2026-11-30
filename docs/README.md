# Shuddle Arena Documentation

[DOCUMENTATION.md](DOCUMENTATION.md) is the main system documentation. The files below support its chapters.

| Chapter in DOCUMENTATION.md | Supporting documents |
|---|---|
| 1. Introduction | [system/SYSTEM_OVERVIEW.md](system/SYSTEM_OVERVIEW.md): description, key features, version, base URL, authentication |
| 2. Risk & System Analysis | [../README.md](../README.md#features): features by role; [../api.md](../api.md#open-product-decisions-open): open product decisions |
| 3. System Design & Development | [system/FRONTEND_ROUTES.md](system/FRONTEND_ROUTES.md): every page route by role; [../db/dbschema.js](../db/dbschema.js): database schema; [../server/README.md](../server/README.md): backend structure |
| 4. Security Policy | [security/SECURITY_MEASURES.md](security/SECURITY_MEASURES.md): implemented controls; [security/SECURITY_TESTS.md](security/SECURITY_TESTS.md): security test results |
| Appendix: API Documentation | [../api.md](../api.md): full API reference and setup; [api/ENDPOINTS_AUTHENTICATION.md](api/ENDPOINTS_AUTHENTICATION.md): endpoint details by module |
| Appendix: Coding Standards | [../CODE_STANDARDS.md](../CODE_STANDARDS.md), [../CONTRIBUTING.md](../CONTRIBUTING.md) |

`api/endpoints/` holds one page per endpoint. It is local-only and not committed (see `.gitignore`).
