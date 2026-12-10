# Muntu

Muntu ("person" in Bemba) helps households in Lusaka, Zambia employ workers legally and fairly.

Status: early scaffold. Sign-in only.

## Structure

- `src/`: React + TypeScript (Vite) app.
- `amplify/`: AWS Amplify Gen 2 backend (Auth with email sign-in).
- `packages/engine/`: payroll engine, pure TypeScript with no runtime dependencies.

## Develop

```bash
npm install
npx ampx sandbox   # deploys a personal backend and writes amplify_outputs.json
npm run dev
npm test
```

## Licence

MIT. See `LICENSE`.
