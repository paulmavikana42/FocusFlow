# FocusFlow

**FocusFlow** est une application web personnelle de gestion du temps et de concentration basée sur la méthode Pomodoro. Conçue avec une esthétique sombre minimaliste (violet électrique sur fond profond `#09070F`), elle combine un minuteur fiable piloté par horodatage, un suivi léger des tâches, des graphiques interactifs adaptatifs (desktop et mobile) et un module d'analyse comportementale assisté par IA.

---

## Stack technique

- **Frontend** : React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Backend léger (Proxy IA & SSR/SPA)** : Express (`server.ts`) avec middleware Vite en développement
- **IA générative** : SDK officiel `@google/genai` (modèle `gemini-4-hydrogen`)
- **Persistance** : `localStorage` (mode démo autonome) avec architecture prête pour **Supabase** (PostgreSQL + RLS)
- **Déploiement** : Vercel / Node.js

---

## Fonctionnalités principales

- **Minuteur Pomodoro fiable (`Focus`)** :
  - Modes `Pomodoro`, `Short Break` et `Long Break` avec calcul du temps restant par différence d'horodatage (`Date.now()`) résistant à la mise en veille des onglets.
  - Raccourcis clavier (`Espace` pour démarrer/mettre en pause, `R` pour réinitialiser) et signal sonore synthétisé via Web Audio API.
  - **Tâches de la session** : création rapide avec estimation (`1 🍅` à `4 🍅`), sélection de la tâche active affichée au centre de l'anneau, incrémentation automatique des Pomodoros réalisés et clôture (*Compléter* ✓ / *Abandonner* ✕).
- **Statistiques & Historique (`Stats`)** :
  - **Mes statistiques** (`Jour`, `Semaine`, `Mois`, `Année`) : KPI clés avec infobulles d'aide contextuelles (`?`), graphique en barres interactif avec inspection tactile type trading sur mobile, anneau de répartition Focus/Pause et barre d'objectif quotidien.
  - **Historique** (`7 jours`, `30 jours`, `12 mois`, `Tout`) : comparaison réelle entre période active et période précédente équivalente, courbe lissée interactive, classement des meilleurs jours, **Historique des tâches** filtrable (`Toutes`, `Complétées`, `Abandonnées`), bannière dynamique et **Analyse & Coach IA**.
- **Personnalisation (`Settings` & `About`)** :
  - Durées configurables, objectif quotidien, thèmes (`Violet`, `Nuit Émeraude`, `Bleu Abysse`), mode sombre/clair et gestion locale de session.

---

## Architecture & Séparation des responsabilités

L'application repose sur une séparation stricte entre l'interface utilisateur et la couche d'accès aux données via **`src/services/metricsService.ts`**.

### Rôle central de `src/services/metricsService.ts`

Aucun composant React ne lit ou n'écrit directement les données brutes :

1. **Contrats TypeScript stricts** : `UserSettings`, `PomodoroSession` (incluant `task_id`), `Task` (`pending | completed | abandoned`), `StatsOverview`, `HistoryOverview` et `AIInsights`.
2. **Mode démo autonome (`localStorage`)** :
   - Au premier lancement, un jeu de données réaliste sur 60 jours et sur la journée en cours (08h–20h) est automatiquement généré pour les sessions et les tâches afin d'alimenter immédiatement les graphiques et le Coach IA.
3. **Architecture prête pour Supabase + RLS** :
   - Toutes les méthodes publiques (`getSettings`, `updateSettings`, `getSessions`, `recordSession`, `getTasks`, `createTask`, `updateTaskStatus`, `incrementTaskPomodoro`, `getTaskHistory`, `generateAIInsights`) sont asynchrones.
   - Le remplacement du stockage local par des appels au client Supabase (tables `user_settings`, `pomodoro_sessions`, `tasks` protégées par des politiques **Row Level Security (RLS)** basées sur `auth.uid() = user_id`) s'effectue dans un seul fichier sans modifier aucun composant UI.

---

## Focus : Architecture et fonctionnement détaillé du Coach IA

Le module **Analyse & Coach IA** (accessible dans `Stats > Historique`) n'est pas un simple chatbot générique : c'est un **pipeline analytique hybride** en 4 couches conçu pour allier **précision mathématique**, **sobriété en jetons**, **confidentialité des données** et **résilience hors-ligne**.

### Vue d'ensemble du pipeline

```text
┌───────────────────────────────────────────────────────────────────────────┐
│ 1. COLLECTE COMPORTEMENTALE (Focus + Minuteur)                            │
│    Task (intention en 🍅) + PomodoroSession (exécution) + Statut final    │
└───────────────────────────────────┬───────────────────────────────────────┘
                                    ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ 2. PRÉ-TRAITEMENT DÉTERMINISTE LOCAL (src/services/metricsService.ts)     │
│    computeAnalyticsSummary() ──► 15 indicateurs chiffrés anonymisés       │
└───────────────────────────────────┬───────────────────────────────────────┘
                                    │ Clic sur « Analyser mes habitudes »
                                    ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ 3. PROXY SERVEUR & CONTRAT GEMINI (server.ts ──► POST /api/ai-insights)   │
│    • Clé GEMINI_API_KEY absente ──► { fallback: true }                    │
│    • Clé présente ──► gemini-4-hydrogen + responseSchema JSON strict      │
│    • Erreur API amont ──► HTTP 502 { error } propagé à l'interface        │
└───────────────────────────────────┬───────────────────────────────────────┘
                                    ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ 4. RESTITUTION EN 3 AXES OU FALLBACK LOCAL (Stats > Historique)           │
│    Régularité & Rythme • Tâches & Estimation • Recommandation actionnable │
└───────────────────────────────────────────────────────────────────────────┘
```

---

### 1. Collecte des signaux comportementaux

Chaque cycle de travail relie trois signaux complémentaires afin de mesurer l'écart entre **ce que vous prévoyez** et **ce que vous réalisez réellement** :

1. **L'intention (`Task`)** : lors de l'ajout d'une tâche dans `Focus`, vous définissez une estimation (`estimated_pomodoros` de `1` à `4 🍅` dans l'interface).
2. **L'exécution réelle (`PomodoroSession`)** : lorsque la tâche est sélectionnée comme active (`activeTaskId`), chaque bloc Focus lancé enregistre son `task_id` et son issue :
   - `completed` : la session est allée à son terme et incrémente automatiquement `completed_pomodoros` sur la tâche liée (même si vous naviguez vers `Stats` ou `Settings` pendant le décompte).
   - `skipped` ou `reset` : le temps réellement écoulé (`actual_seconds`) est tout de même conservé afin de repérer les interruptions et les abandons en cours de bloc.
3. **L'issue de la tâche (`TaskStatus`)** : la tâche est clôturée en `completed` (*Compléter* ✓) ou `abandoned` (*Abandonner* ✕) avec horodatage `completed_at`.

---

### 2. Calcul déterministe local (`computeAnalyticsSummary`)

Plutôt que d'envoyer des centaines d'enregistrements bruts à un LLM (coûteux, lent et sujet aux erreurs d'arithmétique), `metricsService.ts` exécute un **pré-traitement 100 % déterministe côté client** qui extrait exactement **15 métriques agrégées** (`AnalyticsSummaryPayload`) :

| Champ du résumé | Calcul et signification |
| :--- | :--- |
| `totalFocusSessions` | Nombre total de sessions de type `focus` enregistrées |
| `completedFocusSessions` | Nombre de sessions `focus` terminées avec le statut `completed` |
| `skippedOrResetSessions` | Nombre de sessions `focus` interrompues (`skipped` ou `reset`) |
| `successRatePercent` | Ratio `completedFocusSessions / totalFocusSessions` arrondi en `%` |
| `totalFocusHours` | Temps total concentré converti en heures (`1` décimale) |
| `currentStreakDays` | Nombre de jours consécutifs (incluant aujourd'hui ou hier) avec au moins `1` session `focus` complétée |
| `activeDaysLast14` | Nombre de jours distincts avec au moins `1` session réussie sur les `14` derniers jours |
| `peakHourWindow` | Fenêtre de `2h` cumulant le plus de minutes réussies (ex. `10h–12h`, `14h–16h`) |
| `completedTasksCount` | Nombre total de tâches au statut `completed` |
| `abandonedTasksCount` | Nombre total de tâches au statut `abandoned` |
| `pendingTasksCount` | Nombre de tâches encore `pending` |
| `taskCompletionRatePercent` | Part des tâches `completed` sur l'ensemble des tâches clôturées (`completed + abandoned`) |
| `estimatedVsCompletedRatio` | Ratio `Σ completed_pomodoros / Σ estimated_pomodoros` sur les tâches complétées (`> 1` = sous-estimation, `< 1` = marge positive) |
| `avgEstimatedCompleted` | Estimation moyenne (en 🍅) des tâches menées à terme |
| `avgEstimatedAbandoned` | Estimation moyenne (en 🍅) des tâches abandonnées |

#### Confidentialité par construction (Privacy-by-Design)
Lorsque vous cliquez sur **« Analyser mes habitudes »**, seul ce condensé numérique anonyme transite vers le serveur. **Aucun titre de tâche, aucune adresse e-mail et aucun journal détaillé de sessions n'est transmis à l'API IA.**

Exemple exact de payload envoyé à `POST /api/ai-insights` :

```json
{
  "totalFocusSessions": 182,
  "completedFocusSessions": 161,
  "skippedOrResetSessions": 21,
  "successRatePercent": 88,
  "totalFocusHours": 73.4,
  "currentStreakDays": 12,
  "activeDaysLast14": 14,
  "peakHourWindow": "10h–12h",
  "completedTasksCount": 5,
  "abandonedTasksCount": 3,
  "pendingTasksCount": 2,
  "taskCompletionRatePercent": 63,
  "estimatedVsCompletedRatio": 1.1,
  "avgEstimatedCompleted": 2.0,
  "avgEstimatedAbandoned": 3.7
}
```

---

### 3. Synthèse structurée à la demande via Gemini (`server.ts`)

L'appel à l'IA n'est jamais déclenché automatiquement en arrière-plan : il s'exécute uniquement à la demande sur la route serveur `POST /api/ai-insights` :

1. **Sécurité de la clé** : la clé `GEMINI_API_KEY` est lue uniquement côté serveur dans `server.ts` (jamais exposée dans le bundle navigateur). Si la variable est absente ou encore définie sur le placeholder `MY_GEMINI_API_KEY`, le serveur répond immédiatement `{ "fallback": true }`.
2. **Modèle et sortie JSON garantie** : lorsque la clé est active, le serveur interroge **`gemini-4-hydrogen`** via `@google/genai` avec une `systemInstruction` dédiée au coaching Pomodoro et un **`responseSchema` strict (`Type.OBJECT`)** imposant les 6 champs attendus en français :
   - `regularityTitle` / `regularityBody` (**Régularité & Rythme**)
   - `tasksTitle` / `tasksBody` (**Tâches & Estimation**)
   - `recommendationTitle` / `recommendationBody` (**Recommandation actionnable**)
3. **Gestion transparente des erreurs et de la source** :
   - En cas de succès Gemini, la carte affiche le badge discret **« Propulsé par Gemini »** et l'heure de génération.
   - Si l'API Gemini retourne une erreur réelle (quota atteint, clé invalide, etc.), le serveur renvoie un code HTTP `502` avec le message d'erreur explicite pour l'afficher proprement dans l'interface sans masquer la panne.

---

### 4. Moteur de fallback analytique local (`buildLocalAIInsights`)

Si aucune clé Gemini n'est configurée (ou si l'application tourne en statique sans backend Express), `metricsService.ts` bascule de manière transparente sur **`buildLocalAIInsights()`** (identifié dans l'interface par la mention **« Moteur d’analyse local »**).

Ce moteur reproduit les mêmes 3 axes grâce à un arbre de décision déterministe :

- **Régularité & Rythme** : met en avant la série active dès `currentStreakDays >= 5`, ou le taux d'activité sur `14` jours (`activeDaysLast14/14`), accompagné du taux de réussite global et du créneau horaire pic (`peakHourWindow`).
- **Tâches & Estimation** : diagnostique la calibration des estimations à partir de `estimatedVsCompletedRatio` :
  - `> 1.15` : signale une légère sous-estimation de la durée réelle ;
  - `< 0.85` : indique que les tâches sont bouclées plus vite que prévu ;
  - entre `0.85` et `1.15` : confirme des estimations très précises.
- **Recommandation actionnable (arbre priorisé)** :
  1. **Surcharge détectée** (`abandonedTasksCount > 0` et `avgEstimatedAbandoned > avgEstimatedCompleted + 0.5`) → recommande de découper les gros chantiers en blocs de `1–2 🍅` et de les placer sur `peakHourWindow`.
  2. **Interruptions fréquentes** (`successRatePercent < 80`) → conseille de sécuriser les blocs sur `peakHourWindow` et d'ajuster légèrement la durée Focus.
  3. **Dynamique saine** (`successRatePercent >= 80`) → propose de capitaliser sur `peakHourWindow` pour traiter en priorité les tâches encore en attente (`pendingTasksCount`).

---

## Installation locale

### Prérequis
- Node.js `>= 20`
- npm `>= 10`

### Démarrage

```bash
# 1. Cloner le dépôt et installer les dépendances
npm install

# 2. Configurer les variables d'environnement (optionnel en mode démo local)
cp .env.example .env

# 3. Lancer le serveur de développement (Express + Vite sur http://localhost:3000)
npm run dev
```

### Scripts disponibles

| Script | Description |
| :--- | :--- |
| `npm run dev` | Lance `server.ts` via `tsx` avec le middleware Vite sur le port `3000` |
| `npm run build` | Compile l'application frontend dans `dist/` |
| `npm run start` | Démarre le serveur Node.js en mode production |
| `npm run lint` | Vérifie le typage TypeScript (`tsc --noEmit`) |

---

## Variables d'environnement

| Variable | Portée | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Serveur (`server.ts`) | Clé API Gemini utilisée par `POST /api/ai-insights` (injectée via les secrets serveur ; si absente, le fallback local s'active automatiquement). |
| `VITE_GEMINI_API_KEY` | Client (optionnel / référence) | Identifiant de clé côté client si une configuration front-end directe est utilisée hors proxy serveur. |
| `VITE_SUPABASE_URL` | Client | URL du projet Supabase pour activer la persistance distante (remplacement de `localStorage` dans `metricsService.ts`). |
| `VITE_SUPABASE_ANON_KEY` | Client | Clé publique anonyme Supabase (les accès aux données utilisateur reposent sur les politiques RLS). |

---

## Déploiement (Vercel / Node.js)

1. **Build statique ou full-stack** :
   - Commande de build : `npm run build`
   - Dossier de sortie frontend : `dist`
2. **Variables d'environnement** :
   - Ajoutez `GEMINI_API_KEY` (et, lorsque la bascule Supabase est activée, `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`) dans les paramètres du projet sur **Vercel** (ou votre hébergeur Node.js).
3. **Exécution en production** :
   - Démarrez le serveur avec `npm run start` (`NODE_ENV=production`) pour servir à la fois les assets compilés de `dist/` et la route `/api/ai-insights`.
