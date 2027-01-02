Parent DOX: [8020 workspace](../AGENTS.md).

Framework source:
[agent0ai/dox/AGENTS.md](https://github.com/agent0ai/dox/blob/765ae4ac02cc884eefcd41a3d0f71941721adb89/AGENTS.md).

# DOX framework

- DOX is highly performant AGENTS.md hierarchy installed here
- Agent must follow DOX instructions across any edits

## Core Contract

- AGENTS.md files are binding work contracts for their subtrees
- Work products, source materials, instructions, records, assets, and durable
  docs must stay understandable from the nearest applicable AGENTS.md plus every
  parent AGENTS.md above it

## Read Before Editing

1. Read the root AGENTS.md
2. Identify every file or folder you expect to touch
3. Walk from the repository root to each target path
4. Read every AGENTS.md found along each route
5. If a parent AGENTS.md lists a child AGENTS.md whose scope contains the path,
   read that child and continue from there
6. Use the nearest AGENTS.md as the local contract and parent docs for repo-wide
   rules
7. If docs conflict, the closer doc controls local work details, but no child
   doc may weaken DOX

Do not rely on memory. Re-read the applicable DOX chain in the current session
before editing.

## Update After Editing

Every meaningful change requires a DOX pass before the task is done.

Update the closest owning AGENTS.md when a change affects:

- purpose, scope, ownership, or responsibilities
- durable structure, contracts, workflows, or operating rules
- required inputs, outputs, permissions, constraints, side effects, or artifacts
- user preferences about behavior, communication, process, organization, or
  quality
- AGENTS.md creation, deletion, move, rename, or index contents

Update parent docs when parent-level structure, ownership, workflow, or child
index changes. Update child docs when parent changes alter local rules. Remove
stale or contradictory text immediately. Small edits that do not change behavior
or contracts may leave docs unchanged, but the DOX pass still must happen.

## Hierarchy

- Root AGENTS.md is the DOX rail: project-wide instructions, global preferences,
  durable workflow rules, and the top-level Child DOX Index
- Child AGENTS.md files own domain-specific instructions and their own Child DOX
  Index
- Each parent explains what its direct children cover and what stays owned by
  the parent
- The closer a doc is to the work, the more specific and practical it must be

## Child Doc Shape

- Create a child AGENTS.md when a folder becomes a durable boundary with its own
  purpose, rules, responsibilities, workflow, materials, or quality standards
- Work Guidance must reflect the current standards of the project or user
  instructions; if there are no specific standards or instructions yet, leave it
  empty
- Verification must reflect an existing check; if no verification framework
  exists yet, leave it empty and update it when one exists

Default section order:

- Purpose
- Ownership
- Local Contracts
- Work Guidance
- Verification
- Child DOX Index

## Style

- Keep docs concise, current, and operational
- Document stable contracts, not diary entries
- Put broad rules in parent docs and concrete details in child docs
- Prefer direct bullets with explicit names
- Do not duplicate rules across many files unless each scope needs a local
  version
- Delete stale notes instead of explaining history
- Trim obvious statements, repeated rules, misplaced detail, and warnings for
  risks that no longer exist

## Closeout

1. Re-check changed paths against the DOX chain
2. Update nearest owning docs and any affected parents or children
3. Refresh every affected Child DOX Index
4. Remove stale or contradictory text
5. Run existing verification when relevant
6. Report any docs intentionally left unchanged and why

## User Preferences

When the user requests a durable behavior change, record it here or in the
relevant child AGENTS.md

- User administration and My account share profile/password/certificate forms
  and call users-owned operations directly. UUI may call the My account program
  directly from its quick menu; no hooks or command-bus roundtrip are needed.

## Child DOX Index

- [i18n/AGENTS.md](i18n/AGENTS.md): Complete built-in-language presentation
  catalogs.

This root retains repository-wide contracts and files outside the child scopes
below.

- [cbus/AGENTS.md](cbus/AGENTS.md): Declare the public `users.*` and
  `users.sessions.*` administrative commands.
- [events/AGENTS.md](events/AGENTS.md): Schedule indexed authentication-session
  expiry cleanup.
- [hooks/AGENTS.md](hooks/AGENTS.md): Register the post-activation system-user
  initializer.
- [programs/AGENTS.md](programs/AGENTS.md): Expose account, password,
  authentication, and session administration entrypoints.
- [src/AGENTS.md](src/AGENTS.md): Own account operations, password hashing, and
  authentication-session policy.
- [tables/AGENTS.md](tables/AGENTS.md): Describe users, authentication sessions,
  and enrolled client certificates.
- [types/AGENTS.md](types/AGENTS.md): Define reusable user fields, structures,
  and paged value help for database and UUI consumers.
- [vendor/AGENTS.md](vendor/AGENTS.md): Pin and bundle X.509 parsing with
  original types and upstream licenses.

# Purpose

- Own first-party users and authentication sessions as ordinary 80|20 database
  tables.
- This file is the root contract of the independent `the8020/users` repository.

# Ownership

- `widgets/` declares this package's Home tiles and categories through the
  `the8020/packages/widgets.ts` format; the Users tile is visible with
  `the8020.users.user.view`, and the public My account tile (category
  `personal`, shown first) opens `the8020/users/my-account` for every signed-in
  user. Its `my-account-status` data shows the user's first-expiring valid
  certificate only below 30 days left (warning; danger below 10).
- Own authored schemas, administrative command programs, user mutations, and
  authentication sessions and token claims. The Users UUI program owns account
  lists and details, full-name and password editing, enrolled certificates, and
  sign-in administration. My account reuses these forms for the authenticated
  user's own details.
- Own account/password rules, native digest calls and constant-time
  verification, login/logout, session issuance/validation/revocation, and
  application cookie construction. Do not own UUI application sessions, private
  signing keys, kernel principals, sandbox lifecycle, or database credentials.

# Local Contracts

- Users owns nullable account language preference and `language.ts` reads it
  without changing execution eligibility. Missing preferences use the system
  default. My account shows the language; changing it there restarts the current
  UUI session in that language (`restartInLanguage`, which also updates the
  browser choice). Administration edits affect only future sessions and service
  calls; neither changes authentication versions.

- Account mutations enforce `users.user.*` permissions in `src/admin.ts`.
- `declarations/auth-roles.toml` declares the platform roles, synchronized by
  auth as managed roles: `the8020.users.administrator` (`*` → `*`, given to the
  initial Docker user) and `the8020.users.user`, an empty collection to which
  administrators add application roles.
- Account reads enforce `the8020.users.user.view` (value username) in
  `src/admin.ts`: `user()` and `listSessions(username)` require it except for
  the authenticated user's own account; `list()` and the all-users session list
  keep only viewable accounts plus the user's own, through auth's unaudited
  `filter`. Results returned after an authorized mutation are not checked again.
  Authenticated users may edit their own profile, set a first password, replace
  their own password with current-password proof, and revoke their own sign-ins.
  Enablement, deletion, and password removal require explicit authority; system
  execution bypasses checks in auth.
- Creating an account does not create a role. Deletion removes only this
  package's account, certificate, and authentication-session records. After
  commit, publish `users.deleted` with `{ username }`; other packages subscribe
  and clean up their own data. Never import or call another package's cleanup
  here. `declarations/events.toml` documents the event for subscribers. Event
  publication failure reports that deletion already committed.
- User detail links to `the8020/auth/user-roles`; auth owns role management and
  bidirectional navigation. `declarations/auth.toml` documents this package's
  permission keys without enforcing a registry.

- Passwords are stored only as versioned keyed HMAC records with random public
  salts; keys never leave the kernel. Signed JWTs contain an opaque session ID;
  no session secret/hash or token is stored in the sessions table. Credentials
  never enter diagnostics.
- Authentication-session cleanup is indexed by expiry and safe across nodes.
- User and authentication-session listings use a bounded constant number of
  database queries; they never issue one query per returned row. Active-session
  counts require a current auth version, enabled user, and future expiry.
- Listing and summary queries never load password hashes into the program
  Worker.
- `the8020/auth` owns application authorization roles and checks. Package
  programs own user/session transactions and obtain command passwords only from
  execution-scoped secure input. There are no kernel recovery-user commands or
  bootstrap-administrator identity.
- `technical` marks accounts for services, jobs and checks. They authenticate
  services with certificates, HTTP Basic or allowances as before, but never use
  the user interface: `login` refuses them with `technical: true`, and
  `interfaceUser(username)` (enabled and not technical) is the check UUI's shell
  and session services apply. Only `setTechnical` changes the flag; it requires
  `the8020.users.user.edit` even for your own account and, when marking an
  account technical, ends its sign-ins. `users.add --technical` and the
  administration create/edit forms set it; My account never shows it.
- Password presence controls password, token/session, and SSH eligibility.
  Certificate authentication independently requires an enabled account and a
  valid enrolled certificate, allowing certificate-only accounts. Creating a
  user without a password is supported; removing a password invalidates existing
  sessions and SSH eligibility without removing enrolled certificates. Listings
  expose only derived `has_password`, not a second login setting.
- `hooks/ensure-system-user.toml` declares `hook = "post-activate"` and selects
  `the8020/users/ensure-system-user`. Its ordinary program inserts an enabled,
  passwordless `system` user if absent. It never overwrites an existing user.
  System may be disabled, deleted, or given a password through the same commands
  as every other user.
- All kernel principals, including `system`, remain independent of these rows.
  Account creation, disabling, deletion, or table loss never changes execution
  identity or job admission. Password login requires an enabled password-bearing
  row; certificate eligibility stays in this package too.
- Flat `cbus/commands/*.toml` declarations use a required `command` field for
  the complete public name; filenames are arbitrary. They map visible `users.*`
  and `users.sessions.*` commands to non-discoverable ordinary programs. Their
  default exports receive untouched string arguments; invalid input, missing
  users, and duplicate users retain stable command error codes.
- Ordinary package table access uses `/p/the8020/db/mod.ts` and Kysely so
  logical values are encoded and decoded once by the shared descriptor codec.
  Package programs must not compensate for SQLite/PostgreSQL physical-value
  differences.
- `the8020/users/users` opens the account catalog or a supplied username. Shared
  user field help calls this ordinary program lazily; account details link to
  the UUI package's user-filtered sessions program. Keep sign-in status and
  common actions ahead of technical details and deletion, which live under
  Advanced. Mutations reuse `src/admin.ts`; UI programs never load password
  hashes.
- `add` publishes `users.created` (`{ username }`) after inserting the account,
  as the creating user; a publication failure reports that the account was
  created. Auth assigns default roles from it; users never calls auth role
  operations.
- `the8020/users/my-account` takes no target username and reads `currentUser()`.
  It opens shared detail/profile/password forms without account enablement,
  deletion, or password removal. Full names are trimmed, limited to 200
  characters, and default to empty; profile saves preserve existing sign-ins.

- `mod.ts` exposes login/logout/currentUser and the shared authentication
  function. Protected HTTP/WebSocket request setup invokes it inside the
  existing target Worker using the ordinary bridge request scope. Public
  services never run it automatically and retain their configured execution
  user.
- Platform credentials use the lowercase `the8020-authorization` header and
  `the8020_auth_<system ID>` cookie. `authenticationCookie()` obtains the stable
  database-owned `sys-` ID through the system package. Login, token selection,
  rejection, and logout use only that system's cookie. Services publishes the
  same name to the native index for HTTP and console admission. HTTP header
  selection remains case-insensitive.
- Login creates a 12-hour session, then returns the kernel-signed platform JWT
  and cookie header. JWT claims are iss/aud `the8020`, sub `user:<username>`,
  iat/exp in seconds, random 32-hex sid, and current account authVersion as ver.
  Deno checks the session's username/version/expiry and current account state.
- Allowances reuse that same signature and 12-hour session policy. Rows record
  type `username`/`token` and transport `local`/`remote`, with username/remote
  defaults for password sign-ins. Signed transport must match its session row.
  Both types appear in Sign-ins and use the same revoke/account-version checks.
  `issueAllowance()` issues only for the current kernel execution username; the
  native sandbox adapter invokes the ordinary authenticate program as its
  verified owner. No password, per-feature scopes, or second token store exists.
- Local allowances enter services only through native sandbox access or its
  authenticated kernel-peer forwarding. Public HTTP rejects them, including
  loopback HTTP and forged internal headers. Transport integrity belongs to the
  kernel; account/session eligibility still runs in the target Worker.
- Password records use the v1 HMAC-SHA-256 construction documented in
  [src/AGENTS.md](src/AGENTS.md), with one native digest invocation in the
  `package:the8020/users` credential namespace. Usernames remain exact lowercase
  identifiers; rename requires a new password. No Argon2 fallback, credential
  cache or expensive unknown-user work exists. Authentication stays here.
- This accepts database-only theft protection, not a memory-hard work factor:
  obtaining a kernel key or usable digest oracle permits fast password guessing.
  Backups need the original kernel master key, stored separately. Key
  replacement/loss requires password resets as well as existing token and
  encryption recovery. All nodes must provision the same master.
- [CBus recovery](cbus/AGENTS.md) owns the explicit incompatible-credential
  transition. `users.reset-passwords` atomically removes platform passwords and
  sessions and enables one existing recovery account with a securely supplied
  password. Roles, certificates and custom stores remain untouched; no reset
  runs automatically on activation/startup.
- `vendor/` owns the X.509 bundle and licenses; passwords use platform crypto.

- Explicit public logout verifies presented credentials through the kernel
  bridge when needed, revokes their session when valid, and always clears the
  cookie for absent/invalid/expired tokens. Revocation failure returns an error
  with cookie removal. Setting and clearing use Path=/, HttpOnly, SameSite=Lax,
  and Secure for HTTPS. Stale cookies do not block public login, which replaces
  them on success.
- Native SSH and console admission use `programs/authenticate` through ordinary
  jobs with normal mounts and secure inputs. HTTP Basic and certificate requests
  call the shared password/certificate functions directly through `authenticate`
  in the target service Worker, creating no authentication job or session. The
  hook receives private credential input, reads password from its
  execution-local secret, and returns a canonical user or rejection Response.
  Token input carries verified claims and cookie-selection provenance; handlers
  see no credentials. Minute expiry cleanup uses `events/cleanup-sessions.toml`
  with `event = "minute"` to invoke the existing sessions-cleanup program.
- Client certificates use exact SHA-256 DER enrollment in
  `tables/certificates.ts`. One fingerprint belongs to one user; per-user
  listings and enrollment are bounded to 100. Accept one public PEM/DER client
  certificate, validate its validity and usage, and retain public metadata only.
  Never accept private keys. Owners may manage their own enrollment; other
  callers require `the8020.users.user.certificates`. Native TLS proves
  possession; the shared authentication function resolves the fingerprint with
  one indexed join on every request. Revocation and account disablement apply to
  existing/resumed connections. Enrollment and deletion serialize on the account
  row. Roles remain unchanged.

# Work Guidance

- Build only what the request and established contracts require. Before adding a
  mechanism, identify that need and why existing owners or standard tools cannot
  meet it. Do not invent stronger guarantees for hypothetical cases. Remove
  unsupported additions at closeout; agent-written tests and DOX do not
  authorize them. Preserve required correctness, security, and data integrity.

- Keep account and authentication policy in this Deno package and use the
  ordinary Worker and typed cryptographic bridge. Do not move login rules into
  the kernel or add a separate authentication runtime.
- Reuse user schemas and the shared database codec across consumers. Keep
  authentication-session lifetime distinct from UUI, terminal, and execution
  lifetimes, and verify policy changes through the relevant entrypoint with
  bounded queries and cleanup.

## UI Rules

- Do not add explanatory helper copy that restates what the control already
  implies (e.g. "optional", "works without selection", "failure falls back to
  X"). Prefer clear labels and option text; surface status in results when
  needed, not as instructional paragraphs under every field.
- Keep UI copy concise. Avoid tutorial-style descriptions unless the user
  explicitly asks for onboarding help.

# Verification

- Run package tasks inside an 80|20 Deno workspace; its root config supplies
  platform imports. The package config owns dependencies and tasks.

- `deno task check` formats, lints, and type-checks all table modules and
  programs.
- `deno task test` verifies schemas, password behavior, SQLite-backed login,
  session revocation/disablement, header precedence, and stale-cookie removal.
  It also verifies account/session deletion and event emission with no other
  package's tables present.
