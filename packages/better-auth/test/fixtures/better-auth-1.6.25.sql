-- SQLite database created and populated by the published better-auth@1.6.25.
-- npm integrity: sha512-fvoq+oCO+FF5fpP3XfU7znRyGFpHB77UG2EyxsKNy+Cak7Q5pELu+auvvDveQbWQxcoKugZ7jYQQPFQLpUTGOw==
--
-- Do not regenerate inside this workspace: its overrides replace 1.6 with 1.7.
-- The core schema is textually the same in both, so only the recipe shows the origin.
-- All rows are synthetic. To regenerate, in an empty directory outside the repository:
--   npm init -y && npm install --save-exact better-auth@1.6.25
--   grep '^--| ' <this file> | cut -c5- > generate.mts
--   bun generate.mts && sqlite3 legacy.sqlite .dump
-- Then replace the dump below, and the cookie and SHA-256 in SQLite.test.ts.
--
--| import { Database } from "bun:sqlite";
--| import { betterAuth } from "better-auth";
--| import { getMigrations } from "better-auth/db/migration";
--| import { version } from "better-auth/package.json";
--| if (version !== "1.6.25") throw new Error(`Expected better-auth 1.6.25, got ${version}`);
--| const options = {
--|   baseURL: "http://localhost:3000",
--|   emailAndPassword: { enabled: true },
--|   secret: "test-secret-test-secret-test-secret",
--|   database: new Database("legacy.sqlite", { create: true }),
--| };
--| await (await getMigrations(options)).runMigrations();
--| const { api } = betterAuth(options);
--| const credentials = { email: "existing@example.com", password: "password1234" };
--| await api.signUpEmail({ body: { ...credentials, name: "Existing User" } });
--| const signIn = await api.signInEmail({ body: credentials, asResponse: true });
--| console.log(signIn.headers.getSetCookie()[0]!.split(";")[0]);

PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;
CREATE TABLE IF NOT EXISTS "user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" integer not null, "image" text, "createdAt" date not null, "updatedAt" date not null);
INSERT INTO user VALUES('nxGsSTn3kdB27m4J7mmnKXatUR0zYHFe','Existing User','existing@example.com',0,NULL,'2026-12-31T14:00:12.470Z','2026-12-31T14:00:12.470Z');
CREATE TABLE IF NOT EXISTS "session" ("id" text not null primary key, "expiresAt" date not null, "token" text not null unique, "createdAt" date not null, "updatedAt" date not null, "ipAddress" text, "userAgent" text, "userId" text not null references "user" ("id") on delete cascade);
INSERT INTO session VALUES('SXsKOonzYujFNrKqd9oNtHomMKVtuAN9','2027-01-07T14:00:12.473Z','gH5dlnG14AnuhKNQaKDiG3f6utYJ5fGc','2026-12-31T14:00:12.473Z','2026-12-31T14:00:12.473Z','','','nxGsSTn3kdB27m4J7mmnKXatUR0zYHFe');
INSERT INTO session VALUES('MBA29aHoubN6fYIZELu9PcVFHrqWlm3n','2027-01-07T14:00:12.524Z','8KoEauyoCJ9c3B4sfY7bLPQg6XuuqYI4','2026-12-31T14:00:12.524Z','2026-12-31T14:00:12.524Z','','','nxGsSTn3kdB27m4J7mmnKXatUR0zYHFe');
CREATE TABLE IF NOT EXISTS "account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" date, "refreshTokenExpiresAt" date, "scope" text, "password" text, "createdAt" date not null, "updatedAt" date not null);
INSERT INTO account VALUES('DonAao2FTHM12fHVwrX65WuEBdHI9Prw','nxGsSTn3kdB27m4J7mmnKXatUR0zYHFe','credential','nxGsSTn3kdB27m4J7mmnKXatUR0zYHFe',NULL,NULL,NULL,NULL,NULL,NULL,'e58cd1667ea7ed4aeb745dec54be6c69:f32b1a09eb9f53ee6593ab04dd6a07e468647142a763599843fc4823029631e48d5449e78c698f8c0c09450c116778b7495eaa10e6ee43abd494823246753af7','2026-12-31T14:00:12.472Z','2026-12-31T14:00:12.472Z');
CREATE TABLE IF NOT EXISTS "verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" date not null, "createdAt" date not null, "updatedAt" date not null);
CREATE INDEX "session_userId_idx" on "session" ("userId");
CREATE INDEX "account_userId_idx" on "account" ("userId");
CREATE INDEX "verification_identifier_idx" on "verification" ("identifier");
COMMIT;
