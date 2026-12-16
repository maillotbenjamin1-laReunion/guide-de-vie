# Guide de vie

Application web installable (PWA), pensée pour le téléphone : un arbre Question, Réponses classées, sous-questions, avec sauvegarde par export/import. Les données restent sur l'appareil (IndexedDB) ; aucun serveur, aucun compte, aucun traceur.

Site publié : https://maillotbenjamin1-lareunion.github.io/guide-de-vie/

## Installer sur iPhone
Ouvrir l'adresse ci-dessus dans Safari, puis Partager, « Sur l'écran d'accueil ». L'appli fonctionne ensuite hors connexion.

## Développer
Node 24 (`.nvmrc`).

```bash
npm ci
npm run dev          # http://<ip-locale>:5173 (ouvrable depuis un téléphone sur le même Wi-Fi)
npm run lint && npm run typecheck && npm test
npm run test:e2e     # Playwright ; une fois : npx playwright install webkit chromium
npm run test:e2e:pwa
npm run preview:pages  # build comme sur GitHub Pages, http://localhost:4173/guide-de-vie/
```

## Déploiement
Chaque push sur `master` lance `.github/workflows/deploy.yml` : lint, typecheck, tests unitaires et e2e, puis build (`BASE_PATH=/guide-de-vie/`) et publication de `dist/` sur GitHub Pages.

Les données de l'appli sont liées à l'adresse du site : ne pas renommer le dépôt ni changer de domaine sans exporter d'abord ses données.

Spécification et choix techniques : `SPEC.md`. Conventions : `CLAUDE.md`.
