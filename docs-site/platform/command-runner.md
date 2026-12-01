# Command Runner

The browser sends a command ID, never a shell string. The server resolves the ID against a fixed catalog. Arbitrary shell, pipes, redirects and user-provided executable paths are not accepted.

The initial catalog is read-only diagnostics. Docker execution is disabled unless explicitly enabled on a host configured for sandboxing.

## Required isolation for writable workspaces

- One disposable container or microVM per task.
- Non-root UID, dropped capabilities and seccomp/AppArmor profile.
- No Docker socket and no host filesystem mounts.
- Network disabled by default; narrowly scoped egress only when approved.
- Read-only base image and bounded writable workspace volume.
- CPU, memory, PID, disk, output and wall-clock limits.
- Kill the process group on timeout or cancellation.
- Destroy the workspace after artifacts are collected.

A writable repository workspace is not enabled in this preview.
