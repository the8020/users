Parent DOX: [users DOX](../AGENTS.md).

# Purpose

- Expose account, password, authentication, and session administration
  entrypoints.

# Ownership

- Own manifests and ordinary programs; `../src/` owns shared authentication and
  account behavior. The users child owns interactive account administration.

# Local Contracts

- `authenticate`, `add`, `set-password`, and `reset-passwords` use one slot with
  no idle retention to keep credential handling in fresh Workers.
- `sessions-cleanup` deletes expired rows through the sessions table directly,
  without loading account administration on each minute event. It requests 90
  idle seconds and a single local slot; compute the cutoff on every call.
- Preserve raw command arguments and stable intentional command error codes.
- Use execution-scoped secure input for passwords and the existing ordinary job
  path for SSH/console authentication.
- Account eligibility governs interactive login and stays independent from
  structural kernel execution principals.
- Authenticate's `allowance` operation uses the calling execution owner and
  issues a local users token. The native sandbox adapter supplies that owner; a
  positional username never selects the allowance's identity.
- Authenticate's `certificate` operation takes a native-verified fingerprint and
  returns the eligible username or null. Unlike password/user modes, the
  identity comes from enrollment; callers cannot select its account.
- `widget-status` is the non-interactive data program of the Home Users tile:
  account count plus signed-in and disabled counts from the shared `list()`.
- `my-account-status` is the data program of the Home My account tile: empty
  unless the signed-in user's first-expiring certificate has under 30 days left.

- `set-password` takes the replacement from `password` and passes the optional
  `current-password` secure input to the shared self-target check. Neither
  password comes from positional arguments.
- `reset-passwords` requires exactly `<recovery-username> --confirm` and the
  existing execution-local `password` secure input. It delegates the complete
  transaction to `src/admin.ts`; no startup migration or plaintext argv exists.

# Work Guidance

# Verification

- From the repository root, run `deno task check` and `deno task test`.

# Child DOX Index

- [users/AGENTS.md](users/AGENTS.md): Provide the account catalog, linked user
  detail, passwords, enrolled certificates, sign-ins, and advanced account
  actions.
- [my-account/AGENTS.md](my-account/AGENTS.md): Open the authenticated user's
  profile, password, and certificate forms from the UUI quick menu.
