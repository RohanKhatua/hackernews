# Security policy

## Reporting a vulnerability

Please report security issues **privately** to **contact@rohankhatua.dev**. Do not open a public issue for a
vulnerability.

Include:

- The affected route, component, or dependency
- Steps to reproduce (or a proof of concept)
- Impact and any suggested fix

You can expect an acknowledgement within 72 hours. Fixes are shipped on `main` through the CI and deploy
pipelines (see `.github/workflows/`).

## Scope

- The deployed app at `https://hn.rohankhatua.dev`
- The Cloudflare Workers in this repository (`hackernews`, `hackernews-cron`)
- Authentication, newsletter, and tracking endpoints

## Supported versions

The latest commit on `main` is supported. Older commits and stale deployments are not.
