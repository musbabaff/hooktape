# Contributing to hooktape

Thank you for your interest in contributing to **hooktape**!

## Development Setup

```bash
git clone https://github.com/musbabaff/hooktape.git
cd hooktape
pnpm install
pnpm verify
```

## Adding a New Webhook Provider

Adding a provider is the fastest and highest-impact way to contribute:

1. Create `src/providers/<provider-id>.ts` implementing the `WebhookProvider` interface from `src/types.ts`.
2. Link the official signature specification in `docsUrl`.
3. Use timing-safe comparison (`safeEqual` from `src/crypto.ts`) and timestamp tolerance checks (`checkTimestampTolerance`) whenever the provider signs timestamps.
4. Register the provider in `src/providers/index.ts` and add its signature header to `detectProviderFromHeaders()`.
5. Run `pnpm verify`. `test/providers.test.ts` automatically validates sign/verify roundtrips, payload tampering rejection, wrong-secret rejection, and header auto-detection for every registered provider.

## Pull Request Checklist

- [ ] Code compiles cleanly with `pnpm typecheck`.
- [ ] All tests pass via `pnpm test`.
- [ ] Zero runtime dependencies added to `package.json`.
- [ ] Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `test:`).
