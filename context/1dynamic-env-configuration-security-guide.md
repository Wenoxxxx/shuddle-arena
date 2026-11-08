# Dynamic Environment Configuration Management

## Implementation and Security Guide

**Stack:** React + Vite, Node.js + Express, MongoDB\
**Goal:** Allow an authorized administrator to configure or rotate
integration credentials (such as Google OAuth and reCAPTCHA) through an
admin interface without manually editing the server's `.env` file.

------------------------------------------------------------------------

## 1. Core design decision

Do **not** let the browser write to the server's `.env` file.

A browser cannot and should not have filesystem access to the backend's
deployment environment. Instead, implement a backend configuration API
and store administrator-managed integration settings in a secure runtime
configuration store.

Use:

-   `.env` for deployment/bootstrap secrets, such as database connection
    strings and the encryption key.
-   An encrypted database collection or a dedicated secrets manager for
    credentials administrators need to change while the application is
    running.
-   A backend configuration service that retrieves, decrypts, validates,
    and supplies credentials to integration services.

This avoids treating `.env` as a runtime database. Changing a `.env`
file does not automatically update `process.env`, already-created SDK
clients, containers, or other running application instances.

### High-level flow

``` text
Admin browser
   |
   | HTTPS request (authenticated admin session)
   v
Express configuration API
   |
   | authorization + validation + audit
   v
Configuration service
   |
   | encrypt sensitive values
   v
Encrypted configuration storage
   |
   | decrypt only inside backend when needed
   v
Google OAuth / reCAPTCHA / other integration services
```

The frontend must never receive private secrets after saving them.

------------------------------------------------------------------------

## 2. Decide what belongs in runtime configuration

Create an explicit allowlist of supported settings. Never accept
arbitrary environment-variable names or arbitrary object properties from
the client.

Example configuration catalog:

  ----------------------------------------------------------------------------
  Integration      Setting                         Sensitive? Where it is used
  ---------------- -------------------- --------------------- ----------------
  Google OAuth     Client ID                       Usually no Backend OAuth
                                                              flow

  Google OAuth     Client secret                          Yes Backend OAuth
                                                              flow

  reCAPTCHA        Site key                                No Browser widget

  reCAPTCHA        Secret key                             Yes Backend
                                                              verification

  Google Maps      Browser-restricted         Usually no, but Browser map
                   key                            restrict it 

  Email provider   API key/password                       Yes Backend mail
                                                              service
  ----------------------------------------------------------------------------

Important distinctions:

-   A reCAPTCHA **site key** is designed to be visible in the browser.
    Its **secret key** must remain on the server.
-   A Google OAuth **client secret** must remain on the server. A client
    ID is not a secret.
-   A browser-facing API key is not made safe merely by hiding it in an
    admin form. Restrict it by allowed origins, APIs, quotas, and other
    provider controls.
-   Some integrations require both frontend and backend settings. The
    backend should expose only explicitly public values, never the
    private secret.

Do not put database passwords, session-signing keys, encryption keys, or
other infrastructure secrets into this admin-managed feature. Those
belong in deployment secrets management.

------------------------------------------------------------------------

## 3. Suggested project structure

``` text
server/
  src/
    modules/
      configurations/
        configuration.routes.js
        configuration.controller.js
        configuration.service.js
        configuration.model.js
        configuration.catalog.js
        configuration.validation.js
      integrations/
        google-auth/
          google-auth.service.js
        recaptcha/
          recaptcha.service.js
    middleware/
      authenticate.js
      requireAdmin.js
    security/
      encryption.js
    app.js

frontend/
  src/
    pages/
      admin/
        settings/
          IntegrationsSettings.jsx
    services/
      configurationApi.js
```

Keep configuration handling in one module. Integration modules should
not independently query the database or implement their own encryption
logic.

------------------------------------------------------------------------

## 4. Bootstrap secrets and encryption key

The backend needs a stable encryption key that is **not stored in the
same database as the encrypted credentials**.

Example server `.env`:

``` dotenv
NODE_ENV=development
MONGODB_URI=mongodb://127.0.0.1:27017/my_system

# Example only: generate a cryptographically random 32-byte key
# and encode it as 64 hexadecimal characters.
CONFIG_ENCRYPTION_KEY_HEX=replace_with_64_hex_characters
```

Generate a key locally using Node.js:

``` bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Store the generated key in a deployment secret manager or protected
server environment variable. Do not commit it to Git, put it in Vite
variables, send it to the browser, or store it beside the encrypted
values.

For production, prefer a managed secrets manager or KMS where practical.
Plan key rotation and secure backup before deploying. If the encryption
key is lost, encrypted values may become unrecoverable.

Add `.env` to `.gitignore`:

``` gitignore
.env
.env.*
!.env.example
```

Commit only a `.env.example` containing placeholder values, never real
credentials.

------------------------------------------------------------------------

## 5. Encrypt sensitive values with authenticated encryption

Use an authenticated encryption mode such as AES-256-GCM. GCM detects
tampering as well as encrypting the value.

Install dependencies:

``` bash
npm install express mongoose zod
```

Create `src/security/encryption.js`:

``` javascript
import crypto from "node:crypto";

const keyHex = process.env.CONFIG_ENCRYPTION_KEY_HEX;

if (!keyHex || !/^[0-9a-fA-F]{64}$/.test(keyHex)) {
  throw new Error(
    "CONFIG_ENCRYPTION_KEY_HEX must be a 32-byte key encoded as 64 hex characters"
  );
}

const KEY = Buffer.from(keyHex, "hex");

export function encryptSecret(plaintext) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", KEY, iv);

  const ciphertext = Buffer.concat([
    cipher.update(String(plaintext), "utf8"),
    cipher.final()
  ]);

  const tag = cipher.getAuthTag();

  return {
    algorithm: "aes-256-gcm",
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    ciphertext: ciphertext.toString("base64")
  };
}

export function decryptSecret(encrypted) {
  if (encrypted.algorithm !== "aes-256-gcm") {
    throw new Error("Unsupported encryption algorithm");
  }

  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    KEY,
    Buffer.from(encrypted.iv, "base64")
  );

  decipher.setAuthTag(Buffer.from(encrypted.tag, "base64"));

  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(encrypted.ciphertext, "base64")),
    decipher.final()
  ]);

  return plaintext.toString("utf8");
}
```

Do not log plaintext values, encryption keys, decrypted configuration
objects, or request bodies containing secrets. Restrict access to
database backups as well.

------------------------------------------------------------------------

## 6. Define an allowlisted configuration catalog

Create `src/modules/configurations/configuration.catalog.js`:

``` javascript
export const CONFIG_CATALOG = {
  google: {
    clientId: {
      sensitive: false,
      required: true
    },
    clientSecret: {
      sensitive: true,
      required: true
    }
  },

  recaptcha: {
    siteKey: {
      sensitive: false,
      required: true
    },
    secretKey: {
      sensitive: true,
      required: true
    }
  }
};
```

This catalog is the authority for which settings may be changed. Do not
accept a key simply because the client submitted it.

In a larger system, add provider-specific validation, formats,
environment restrictions, and integration-specific activation rules.

------------------------------------------------------------------------

## 7. Create the database model

Example `src/modules/configurations/configuration.model.js`:

``` javascript
import mongoose from "mongoose";

const configurationSchema = new mongoose.Schema(
  {
    provider: {
      type: String,
      required: true,
      unique: true,
      index: true
    },

    // Public values may be stored as ordinary strings.
    publicValues: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },

    // Sensitive values are stored as encrypted envelopes.
    secretValues: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    }
  },
  { timestamps: true }
);

export default mongoose.model(
  "SystemConfiguration",
  configurationSchema
);
```

The database document should contain encrypted secret envelopes, not
plaintext secrets. Consider a stricter schema or separate collection if
your configuration catalog grows. Ensure database access is limited to
the backend service account.

------------------------------------------------------------------------

## 8. Validate and save configuration on the backend

Install and use a schema validator such as Zod. Validate both the
provider and the allowed fields. Reject unknown keys instead of silently
storing them.

Example service logic:

``` javascript
import Configuration from "./configuration.model.js";
import { CONFIG_CATALOG } from "./configuration.catalog.js";
import { encryptSecret } from "../../security/encryption.js";

export async function saveProviderConfiguration({
  provider,
  values,
  adminId
}) {
  const definition = CONFIG_CATALOG[provider];

  if (!definition) {
    throw new Error("Unsupported configuration provider");
  }

  if (!values || typeof values !== "object" || Array.isArray(values)) {
    throw new Error("Invalid configuration values");
  }

  const allowedKeys = Object.keys(definition);

  for (const key of Object.keys(values)) {
    if (!allowedKeys.includes(key)) {
      throw new Error(`Unsupported setting: ${key}`);
    }

    if (typeof values[key] !== "string") {
      throw new Error(`Invalid value for ${key}`);
    }

    if (values[key].length > 4096) {
      throw new Error(`Value is too long for ${key}`);
    }
  }

  const publicValues = {};
  const secretValues = {};

  for (const [key, rule] of Object.entries(definition)) {
    const value = values[key];

    // An omitted or blank secret means "leave the existing value unchanged".
    if (value === undefined || value === "") {
      continue;
    }

    if (rule.sensitive) {
      secretValues[key] = encryptSecret(value);
    } else {
      publicValues[key] = value;
    }
  }

  const existing = await Configuration.findOne({ provider });

  const update = {
    updatedBy: adminId
  };

  if (Object.keys(publicValues).length) {
    update.$set = { publicValues };
  }

  if (Object.keys(secretValues).length) {
    update.$set = {
      ...(update.$set || {}),
      secretValues
    };
  }

  return Configuration.findOneAndUpdate(
    { provider },
    {
      $set: {
        ...(update.$set || {}),
        updatedBy: adminId
      },
      $setOnInsert: { provider }
    },
    { new: true, upsert: true, runValidators: true }
  );
}
```

**Production implementation notes:**

-   The example illustrates the flow, not a complete drop-in service.
    Review update semantics carefully and test partial updates so
    omitted fields are preserved.
-   If a secret is blank, do not overwrite the existing secret with an
    empty value.
-   Implement explicit secret deletion as a separate, confirmed
    operation.
-   Enforce required fields when first configuring a provider, but allow
    partial updates after initial setup.
-   Use provider-specific validation and safe error messages.
-   Consider optimistic concurrency/version checks so two administrators
    cannot accidentally overwrite each other's changes.

A safer implementation can use a single `values` object internally,
merge it with the existing document, then encrypt and persist the
complete result in a transaction or atomic update.

------------------------------------------------------------------------

## 9. Protect the configuration routes

Example routes:

``` javascript
import { Router } from "express";
import {
  getConfigurationStatus,
  updateConfiguration
} from "./configuration.controller.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireAdmin } from "../../middleware/requireAdmin.js";

const router = Router();

router.use(authenticate);
router.use(requireAdmin);

router.get("/", getConfigurationStatus);
router.put("/:provider", updateConfiguration);

export default router;
```

Mount them:

``` javascript
app.use(
  "/api/admin/configurations",
  configurationRoutes
);
```

The middleware must verify the user's identity and current admin
permission on the server. Hiding the settings page in React is not
authorization.

For cookie-based sessions, configure secure, HttpOnly, SameSite cookies
and CSRF protection for state-changing requests. For bearer tokens,
validate signature, issuer, audience, expiration, and revocation/session
policy. Apply rate limits and request-size limits.

------------------------------------------------------------------------

## 10. Never return secrets to the frontend

The frontend needs to know whether a secret is configured, not its
value.

Example safe status response:

``` json
{
  "google": {
    "clientId": "example-client-id",
    "clientSecret": {
      "configured": true,
      "masked": true
    }
  },
  "recaptcha": {
    "siteKey": "example-site-key",
    "secretKey": {
      "configured": true,
      "masked": true
    }
  }
}
```

Do not return encrypted values either. Encryption is not a reason to
expose stored secret material to the browser.

When the administrator wants to rotate a secret, show an empty password
input with helper text such as "Leave blank to keep the current secret."
Only the newly submitted value should be sent to the server.

------------------------------------------------------------------------

## 11. Frontend API and settings form

Create `frontend/src/services/configurationApi.js`:

``` javascript
export async function getConfigurationStatus(token) {
  const response = await fetch("/api/admin/configurations", {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });

  if (!response.ok) {
    throw new Error("Unable to load configuration status");
  }

  return response.json();
}

export async function updateConfiguration(provider, values, token) {
  const response = await fetch(
    `/api/admin/configurations/${encodeURIComponent(provider)}`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(values)
    }
  );

  if (!response.ok) {
    throw new Error("Unable to update configuration");
  }

  return response.json();
}
```

Use your application's established authentication mechanism. Do not
hardcode tokens or store long-lived authentication tokens in insecure
browser storage.

Example React form:

``` jsx
import { useState } from "react";
import { updateConfiguration } from "../../../services/configurationApi";

export default function GoogleSettings({ token }) {
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setMessage("");

    try {
      await updateConfiguration(
        "google",
        {
          ...(clientId ? { clientId } : {}),
          ...(clientSecret ? { clientSecret } : {})
        },
        token
      );

      setClientSecret("");
      setMessage("Configuration saved.");
    } catch {
      setMessage("Could not save configuration. Check the inputs and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <label>
        Google Client ID
        <input
          value={clientId}
          onChange={(event) => setClientId(event.target.value)}
          autoComplete="off"
        />
      </label>

      <label>
        Google Client Secret
        <input
          type="password"
          value={clientSecret}
          onChange={(event) => setClientSecret(event.target.value)}
          autoComplete="new-password"
          placeholder="Leave blank to keep the current secret"
        />
      </label>

      <button type="submit" disabled={saving}>
        {saving ? "Saving..." : "Save configuration"}
      </button>

      {message && <p role="status">{message}</p>}
    </form>
  );
}
```

For production, load and display the current public client ID and
secret-configured status from the status endpoint. Clear secret inputs
after successful saves. Avoid putting submitted values in local storage,
session storage, URLs, analytics events, error reports, or client-side
logs.

------------------------------------------------------------------------

## 12. Use the latest configuration in integration services

The integration service should be the only place that reads private
integration credentials.

Example pattern:

``` javascript
import Configuration from "../../modules/configurations/configuration.model.js";
import { decryptSecret } from "../../security/encryption.js";

export async function getGoogleCredentials() {
  const config = await Configuration.findOne({
    provider: "google"
  }).lean();

  if (!config) {
    throw new Error("Google OAuth is not configured");
  }

  const clientId = config.publicValues?.clientId;
  const encryptedSecret = config.secretValues?.clientSecret;

  if (!clientId || !encryptedSecret) {
    throw new Error("Google OAuth configuration is incomplete");
  }

  return {
    clientId,
    clientSecret: decryptSecret(encryptedSecret)
  };
}
```

Use the returned credentials only in backend code. Do not send the
secret to the frontend.

If your OAuth library creates a client object once at startup, changing
the database record will not automatically update that object. Build a
controlled reinitialization mechanism or retrieve the current
configuration when starting each relevant operation. If caching is
necessary, invalidate the cache after a successful update.

For reCAPTCHA, the browser uses the public site key to render the
widget. The backend uses the secret key to verify the submitted response
token with Google's verification endpoint. Never perform secret-key
verification in React.

------------------------------------------------------------------------

## 13. Add a Test Connection workflow

A useful administrator experience is:

1.  Enter new credentials.
2.  Click **Test Connection**.
3.  Backend validates the credentials with the provider.
4.  Display a safe success or failure result.
5.  Click **Save and Activate** only after validation.

Do not expose raw provider errors if they contain credentials, request
headers, or sensitive response data. Log a sanitized diagnostic
identifier instead.

For providers where testing has side effects or costs, explain this to
the administrator and apply rate limits.

------------------------------------------------------------------------

## 14. Audit logging and change history

Record metadata for every configuration change:

``` javascript
{
  actorId: "admin-user-id",
  provider: "google",
  action: "credential_updated",
  changedFields: ["clientSecret"],
  timestamp: new Date(),
  result: "success"
}
```

Never store the old or new secret in the audit log.

Consider:

-   Who changed the configuration.
-   Which provider and field changed.
-   When the change happened.
-   Whether validation or connection testing succeeded.
-   Whether the change was activated or rolled back.

Restrict audit-log access and define a retention policy.

------------------------------------------------------------------------

## 15. Production security checklist

### Authentication and authorization

-   [ ] Only authenticated users can access configuration routes.
-   [ ] The backend verifies admin permissions on every request.
-   [ ] Permission changes take effect promptly.
-   [ ] State-changing requests are protected against CSRF where cookie
    authentication is used.
-   [ ] Rate limits and request-size limits are configured.

### Secret handling

-   [ ] Private credentials are encrypted using authenticated
    encryption.
-   [ ] Encryption keys are stored outside the database.
-   [ ] Encryption keys are not committed to source control.
-   [ ] Secrets never appear in frontend responses.
-   [ ] Secrets are not written to logs, analytics, URLs, or error
    messages.
-   [ ] Secret fields are cleared after successful submission.
-   [ ] Database backups and exports receive equivalent protection.
-   [ ] Secret rotation and recovery procedures are documented.

### Configuration correctness

-   [ ] Only allowlisted providers and fields can be changed.
-   [ ] Each provider has server-side validation.
-   [ ] Partial updates preserve existing values.
-   [ ] Empty input does not erase an existing secret.
-   [ ] Concurrent updates are handled safely.
-   [ ] Integration clients refresh their configuration after changes.
-   [ ] A failed test does not accidentally activate invalid
    credentials.
-   [ ] Configuration changes are audited.

### Deployment

-   [ ] Production traffic uses HTTPS.
-   [ ] `.env` and other secret files are excluded from Git.
-   [ ] `.env.example` contains placeholders only.
-   [ ] Database access uses least-privilege credentials.
-   [ ] Production secrets are supplied through deployment secrets
    management.
-   [ ] Encryption-key backup and rotation are tested.
-   [ ] Error monitoring redacts request bodies and authorization
    headers.

------------------------------------------------------------------------

## 16. Recommended implementation order

Build this incrementally rather than implementing every integration at
once.

  Phase   Deliverable
  ------- -------------------------------------------------------------
  1       Configuration catalog and database model
  2       Encryption/decryption utility and key management
  3       Admin-only API with validation
  4       Safe configuration-status endpoint
  5       React settings page with masked secret fields
  6       One integration, preferably reCAPTCHA or Google OAuth
  7       Test Connection and activation workflow
  8       Audit logs, secret rotation, and recovery
  9       Add other integrations using the same configuration service

Start with one provider and verify the complete lifecycle: configure,
encrypt, persist, retrieve, decrypt on the server, use the integration,
rotate the credential, and confirm the frontend never receives the
private secret.

------------------------------------------------------------------------

## 17. Final architecture recommendation

For a system inherited by a new administrator, use this division of
responsibility:

  -----------------------------------------------------------------------
  Component                           Responsibility
  ----------------------------------- -----------------------------------
  `.env` / deployment secrets         Database URI, encryption key,
                                      session secrets, infrastructure
                                      configuration

  Configuration API                   Authentication, authorization,
                                      validation, and updates

  Encrypted configuration database    Runtime integration credentials

  Configuration service               Centralized retrieval, decryption,
                                      caching, and invalidation

  Integration services                Use credentials without exposing
                                      them

  Admin frontend                      Forms, masked status, validation
                                      feedback, and connection tests

  Audit log                           Accountability and change history
  -----------------------------------------------------------------------

**The key principle:** the administrator manages integration credentials
through the application, but the backend remains the only trusted
component that can access private secrets.

This design is more portable and maintainable than editing `.env` at
runtime, and it works better with deployments involving multiple server
instances, containers, and cloud hosting.
