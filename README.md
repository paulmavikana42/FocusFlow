# FocusFlow

**FocusFlow** est une application de concentration et de suivi **Pomodoro** conçue pour fonctionner de manière fluide sur **Web**, **PWA mobile** et **Desktop Windows (Electron `.exe`)**.

Elle combine un minuteur zéro-dérive indexé sur l'horloge réelle, des **ambiances sonores réelles infinies** hors-ligne (Tempête, Salle de classe, Bibliothèque), une gestion de tâches orientée estimation (`1` à `99` blocs), des statistiques interactives adaptatives, une interface **responsive** à animations **GPU fluides** (`transform`/`opacity`), une architecture **offline-first** synchronisée avec **Supabase** et un **Coach IA hybride** propulsé par **Gemini (`gemini-4-hydrogen`)** en ligne avec relais analytique local hors-ligne.

---

## Sommaire

- [Stack technique](#stack-technique)
- [Arborescence du projet](#arborescence-du-projet)
- [Architecture globale](#architecture-globale)
- [Modèle de données & stockage](#modèle-de-données--stockage)
- [Sous-systèmes critiques en détail](#sous-systèmes-critiques-en-détail)
  - [1. Minuteur Pomodoro zéro-dérive](#1-minuteur-pomodoro-zéro-dérive)
  - [2. Authentification hybride & résilience réseau](#2-authentification-hybride--résilience-réseau)
  - [3. Stratégie Offline-First & Sync Queue](#3-stratégie-offline-first--sync-queue)
  - [4. Notifications multi-plateformes](#4-notifications-multi-plateformes)
  - [5. Coach IA hybride (Gemini + moteur local)](#5-coach-ia-hybride-gemini--moteur-local)
  - [6. Ambiances sonores réelles & hors-ligne](#6-ambiances-sonores-réelles--hors-ligne)
  - [7. Design sobre, responsive, popovers & animations GPU](#7-design-sobre-responsive-popovers--animations-gpu)
- [PWA & Service Worker](#pwa--service-worker)
- [Application Desktop Windows (Electron)](#application-desktop-windows-electron)
- [Variables d'environnement](#variables-denvironnement)
- [Installation, scripts & déploiement](#installation-scripts--déploiement)
- [Guide de contribution & pièges connus (Humains & IA)](#guide-de-contribution--pièges-connus-humains--ia)

---

## Stack technique

| Couche | Technologies | Rôle |
| :--- | :--- | :--- |
| **Frontend** | React `19`, TypeScript `7`, Vite `8`, Tailwind CSS `4`, `lucide-react` | Interface SPA réactive, mobile-first, portails viewport-aware et animations GPU CSS |
| **Typographie** | `Plus Jakarta Sans` (`tabular-nums`) + `JetBrains Mono` | Police principale sur l'UI ; monospace strictement réservé aux touches clavier (`.ff-kbd`) et indices compacts |
| **Audio ambiant** | Web Audio API + 12 MP3 stéréo CC0 / Domaine Public (`/public/audio/`) | Boucles non répétitives par fenêtrage equal-power et mise en cache PWA `CacheFirst` |
| **Backend local / Node** | Express `4`, `tsx`, `dotenv` (`server.ts`) | Proxy API `/api/ai-insights`, middleware Vite en dev, serveur statique SPA en prod |
| **Serverless (Vercel)** | Fonction autonome `api/ai-insights.ts` | Endpoint `POST /api/ai-insights` en production sur Vercel |
| **IA générative** | `@google/genai` (`gemini-4-hydrogen`, `ThinkingLevel.LOW`) | Coaching structuré en JSON strict en 3 axes |
| **Cloud & Auth** | `@supabase/supabase-js` `2` (PostgreSQL + RLS + Realtime) | Authentification e-mail/mot de passe et synchro multi-appareils (optionnel : fallback local) |
| **PWA** | `vite-plugin-pwa` `2` + Workbox + `public/sw-notifications.js` | Cache hors-ligne (app + audio), installabilité et notifications en arrière-plan |
| **Desktop** | Electron `45` + `electron-builder` `26` | Empaquetage Windows `.exe` (NSIS + portable), protocole `app://`, IPC notifications natives |

---

## Arborescence du projet

```text
.
├── api/
│   └── ai-insights.ts              # Fonction Serverless Vercel autonome (POST /api/ai-insights)
├── electron/
│   ├── assets/                     # Icônes desktop (icon.png, icon.ico)
│   ├── main.cjs                    # Processus principal Electron (app://, IPC notifs, powerMonitor)
│   └── preload.cjs                 # Pont contextBridge sécurisé (window.focusflowDesktop)
├── public/
│   ├── audio/                      # 12 enregistrements réels stéréo (tempête/tonnerre, classe, bibliothèque)
│   ├── sw-notifications.js         # Script importé dans le Service Worker (planification notifs)
│   ├── icon.svg                    # Favicon vectoriel
│   ├── apple-touch-icon.png        # Icône iOS
│   ├── pwa-192x192.png             # Icône PWA standard 192px
│   ├── pwa-512x512.png             # Icône PWA standard 512px
│   └── pwa-maskable-512x512.png    # Icône PWA maskable 512px
├── server/
│   └── aiInsights.ts               # Handler Gemini partagé utilisé par Express (server.ts)
├── src/
│   ├── components/
│   │   ├── AboutView.tsx           # Page À propos éditoriale (cycle interactif, principes, raccourcis)
│   │   ├── BackgroundWaves.tsx     # Arrière-plan discret sans blur() lourd
│   │   ├── FocusView.tsx           # Cadran chronographe 60 graduations, modes segmentés, ambiance (Portal/bottom sheet) & tâches
│   │   ├── HelpTooltip.tsx         # Infobulle (?) via createPortal + ResizeObserver + origin-aware animation
│   │   ├── HourglassLogo.tsx       # Logo sablier vectoriel adapté au thème actif
│   │   ├── LoginScreen.tsx         # Connexion, inscription et réinitialisation de mot de passe
│   │   ├── OfflineIndicator.tsx    # Toast discret affiché uniquement hors-ligne (safe-area responsive)
│   │   ├── PWAInstallButton.tsx    # Bouton d'install Chromium ou modale guide Safari iOS (createPortal)
│   │   ├── SettingsView.tsx        # Éditeur brouillon des durées, thèmes, son, notifs et PWA
│   │   ├── Sidebar.tsx             # Rail latéral desktop (88px) + header/tiroir mobile animé
│   │   └── StatsView.tsx           # Vues Mes statistiques & Historique, graphiques scrubbables, Coach IA
│   ├── hooks/
│   │   ├── useOnlineStatus.ts      # Écoute réactive de navigator.onLine
│   │   ├── usePomodoroTimer.ts     # Machine à états minuteur (Date.now, Blob Worker, persistance)
│   │   └── usePWAInstall.ts        # Détection Electron / standalone / iOS / beforeinstallprompt
│   ├── lib/
│   │   └── supabase.ts             # Client Supabase avec wrapper fetchWithTimeout (5 s)
│   ├── services/
│   │   ├── ambientSoundService.ts  # Moteur Web Audio non répétitif (crossfade equal-power, unlock iOS/Chrome)
│   │   ├── authService.ts          # Auth Supabase + cache local résilient + refresh JWT dédupliqué
│   │   ├── metricsService.ts       # Cœur données : localStorage, sync queue, stats, Coach IA
│   │   └── notificationService.ts  # Orchestrateur notifs (Electron > Service Worker > Web API)
│   ├── utils/
│   │   ├── sound.ts                # Carillon Web Audio API (2 notes sinusoïdales, zéro asset)
│   │   └── themes.ts               # Palettes d'accent, hexToRgba() et variables CSS --ff-*
│   ├── App.tsx                     # Coquille racine : bootstrap cache, sync BG, timer global, audio ambiant, shortcuts
│   ├── index.css                   # Import Tailwind v4, tokens :root, courbes/animations GPU Apple-style & scrollbar
│   └── main.tsx                    # Montage React + registerSW() restreint à http(s):
├── .env.example                    # Gabarit des variables d'environnement (sans secrets)
├── .npmrc                          # legacy-peer-deps=true (requis pour la résolution de deps)
├── electron-builder.json           # Config build Windows NSIS + portable -> dist-electron/
├── index.html                      # Métadonnées PWA/OG, langue fr, Plus Jakarta Sans & JetBrains Mono
├── metadata.json                   # Métadonnées AI Studio
├── package.json                    # Scripts npm et dépendances ("type": "module")
├── server.ts                       # Serveur Express + Vite dev middleware + static prod dist/
├── tsconfig.json                   # Config TypeScript (noEmit, bundler, ES2022)
└── vite.config.ts                  # Config Vite 8 + Tailwind v4 + VitePWA + Workbox (/api NetworkOnly, /audio CacheFirst)
```

---

## Architecture globale

Toute l'application respecte une séparation stricte des responsabilités : **aucun composant React ne lit ou n'écrit directement dans `localStorage` ou Supabase**. Toutes les interactions passent par `src/services/` et `src/hooks/`.

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                              UI (src/components/)                          │
│   FocusView · StatsView · SettingsView · AboutView · Sidebar · LoginScreen │
└─────────────────────────────────────┬──────────────────────────────────────┘
                                      │ props / callbacks
                                      ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                           Orchestrateur (src/App.tsx)                      │
│  • Bootstrap synchrone depuis le cache local (zéro flash)                  │
│  • Minuteur global (usePomodoroTimer) actif sur tous les onglets           │
│  • Sync arrière-plan multi-déclencheurs (online, wake, focus, Realtime)    │
│  • Raccourcis clavier globaux (Espace, R)                                  │
└───────────┬─────────────────────────┬──────────────────────────┬───────────┘
            ▼                         ▼                          ▼
┌─────────────────────┐  ┌─────────────────────────┐  ┌──────────────────────┐
│  authService.ts     │  │   metricsService.ts     │  │ notificationService  │
│  • Supabase Auth    │  │ • Cache localStorage    │  │ • Electron IPC       │
│  • Cache résilient  │  │ • Sync Queue FIFO       │  │ • SW TimestampTrigger│
│  • Refresh JWT      │  │ • Stats & Historique    │  │ • Web Notification   │
└──────────┬──────────┘  │ • Pipeline Coach IA     │  └──────────┬───────────┘
           │             └──────┬────────────┬─────┘             │
           ▼                    ▼            ▼                   ▼
┌─────────────────────┐  ┌────────────┐  ┌────────────────┐  ┌───────────────┐
│   Supabase Cloud    │  │ localStorage│ │ POST /api/     │  │ OS / Browser  │
│   • user_settings   │  │ (5 clés v1) │ │ ai-insights    │  │ Notifications │
│   • tasks           │  └────────────┘  │  ├─ Express    │  │ + Web Audio   │
│   • sessions        │                  │  └─ Vercel Fn  │  └───────────────┘
│   • Realtime (RLS)  │                  └───────┬────────┘
└─────────────────────┘                          ▼
                                         ┌────────────────┐
                                         │ Google Gemini  │
                                         │ gemini-4-      │
                                         │ hydrogen (LOW) │
                                         └────────────────┘
```

---

## Modèle de données & stockage

### Clés `localStorage`

Toutes les clés sont versionnées avec le suffixe `_v1` :

| Clé | Service propriétaire | Contenu |
| :--- | :--- | :--- |
| `focusflow_auth_session_v1` | `authService.ts` | `{ userId?, email, loggedInAt }` — conservé en cas de panne réseau, purgé au `logout` / `SIGNED_OUT` |
| `focusflow_settings_v1` | `metricsService.ts` | `UserSettings` (durées, objectif quotidien, son, mode sombre, thème) |
| `focusflow_sessions_v1` | `metricsService.ts` | `PomodoroSession[]` (sessions complétées, passées ou réinitialisées) |
| `focusflow_tasks_v1` | `metricsService.ts` | `Task[]` (`pending`, `completed`, `abandoned`) |
| `focusflow_sync_queue_v1` | `metricsService.ts` | File FIFO `SyncOperation[]` des mutations à pousser vers Supabase |
| `focusflow_ai_insights_v1` | `metricsService.ts` | Dernier `AIInsights` généré (purgé au `logout` / `SIGNED_OUT`) |
| `focusflow_timer_state_v1` | `usePomodoroTimer.ts` | État instantané du minuteur (`mode`, `isRunning`, `endTimestamp`, `pausedRemainingSeconds`, `activeTaskId`, `completedFocusInCycle`) |
| `focusflow_fired_notif_tags_v1` | `notificationService.ts` | Tableau borné (30 derniers tags) empêchant les doublons de notifications |
| `focusflow_ambient_v1` | `ambientSoundService.ts` | Préférence d'ambiance sonore `{ sound, volume }` (`none`, `rain`, `classroom`, `library`) |

### Tables Supabase (protégées par RLS)

Lorsque `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` sont définis, les données sont synchronisées avec 3 tables PostgreSQL filtrées par `user_id` (politiques **Row Level Security** basées sur `auth.uid() = user_id`) :

1. **`user_settings`** : `user_id`, `focus_minutes`, `short_break_minutes`, `long_break_minutes`, `daily_goal_sessions`, `sound_enabled`, `dark_mode`, `theme_name`, `updated_at`.
2. **`tasks`** : `id` (UUID), `user_id`, `title`, `estimated_pomodoros`, `completed_pomodoros`, `status` (`pending | completed | abandoned`), `created_at`, `completed_at`.
3. **`sessions`** : `id` (UUID), `user_id`, `task_id` (nullable), `session_type` (`focus | short_break | long_break`), `planned_minutes`, `actual_seconds`, `status` (`completed | skipped | reset`), `completed_at`.

> Si les variables Supabase sont absentes, l'application bascule automatiquement en mode autonome `localStorage` sans aucune erreur.

### Contrats TypeScript clés (`src/services/metricsService.ts`)

- **`UserSettings`** : réglages par défaut dans `DEFAULT_SETTINGS` (`25 / 5 / 15 min`, objectif `6`, son `true`, sombre `true`, thème `'Violet'`).
- **`Task`** : `estimated_pomodoros` est borné entre `1` et `99` blocs côté UI (`FocusView.tsx`) et côté service (`createTask`).
- **`PomodoroSession`** : enregistre toujours `actual_seconds`, même sur `skipped` ou `reset`, afin de mesurer fidèlement les interruptions.
- **`AIInsights`** : 3 axes (`regularityTitle/Body`, `tasksTitle/Body`, `recommendationTitle/Body`) + `source: 'gemini' | 'local'` + `generatedAt`.

---

## Sous-systèmes critiques en détail

### 1. Minuteur Pomodoro zéro-dérive

Implémenté dans `src/hooks/usePomodoroTimer.ts` et monté globalement dans `src/App.tsx` (il continue de tourner quand l'utilisateur navigue vers `Stats`, `Settings` ou `About`).

- **Horodatage absolu (`Date.now()`)** : aucun compteur incrémental. Chaque tick calcule `Math.ceil((endTimestamp - Date.now()) / 1000)`.
- **Double horloge en arrière-plan** : associe un `setInterval(250ms)` côté thread principal et un **Web Worker inline (`Blob`)** qui maintient des ticks réguliers et un `setTimeout` exact sur `endTimestamp` malgré le throttling des onglets en arrière-plan.
- **Reprise après veille / fermeture** :
  - L'état complet est persisté dans `focusflow_timer_state_v1`.
  - Si `endTimestamp` est dépassé pendant que l'app était fermée ou l'ordinateur en veille, la complétion est stockée dans `pendingExpiredCompletionRef` et traitée dès que `canProcessCompletion` (`authSession && isReady`) est vrai.
  - Les événements `visibilitychange`, `focus` et `focusflow:wake` (émis par Electron `powerMonitor`) forcent un recalage immédiat.
- **Cycle automatique 4:1** : chaque session `focus` complétée incrémente `completedFocusInCycle`. Toutes les 4 sessions, la pause suivante devient `long_break` au lieu de `short_break`.
- **Incrémentation de tâche** : si une tâche est liée (`activeTaskId`) lors d'un bloc `focus` terminé, `incrementTaskPomodoro(taskId)` est appelé automatiquement.
- **Titre d'onglet dynamique** : affiche `MM:SS · Focus — FocusFlow` ou `MM:SS · Pause — FocusFlow` pendant le décompte.

### 2. Authentification hybride & résilience réseau

Implémenté dans `src/lib/supabase.ts` et `src/services/authService.ts` :

- **Timeout strict de 5 s** : `fetchWithTimeout` dans `supabase.ts` empêche les requêtes Supabase de bloquer indéfiniment sur réseau mobile dégradé.
- **Bootstrap instantané** : `App.tsx` lit `getCachedSession()` de façon synchrone au montage pour afficher l'interface sans écran de chargement si l'utilisateur était déjà connecté.
- **Protection contre les déconnexions fantômes** : en cas d'erreur réseau lors de `getSession()` ou d'un refresh JWT, la session mise en cache est conservée. Seuls `authService.logout()` et un événement Supabase `SIGNED_OUT` explicite purgent la session et `focusflow_ai_insights_v1`.
- **Refresh JWT dédupliqué** : `ensureFreshSession()` vérifie une marge de validité de `90 s` et mutualise les appels concurrents via `inFlightSessionRefresh`.

### 3. Stratégie Offline-First & Sync Queue

Implémentée dans `src/services/metricsService.ts` :

1. **Écriture optimiste locale** : toute création/modification met immédiatement à jour `localStorage` et l'UI.
2. **Mise en file intelligente (`enqueueSyncOperation`)** : si le navigateur est hors-ligne ou si Supabase renvoie une erreur retryable (erreur réseau, timeout, erreur JWT `401`/`PGRST301`/`PGRST302`, ou HTTP `408`/`429`/`5xx`), l'opération est ajoutée à `focusflow_sync_queue_v1`.
   - **Déduplication** par `dedupeKey` (ex: plusieurs modifications rapides de réglages ne génèrent qu'un seul `upsert_settings`).
   - **Fusion offline** : les appels `update_task_status` et `increment_task_pomodoro` sur une tâche créée hors-ligne sont directement fusionnés dans son opération `insert_task` en attente.
3. **Rejeu fiable (`flushSyncQueue`)** :
   - Protégé contre la concurrence par `inFlightFlush`.
   - Tente un rafraîchissement JWT unique en cas d'expiration en cours de flush.
   - Traite le code PostgreSQL `23505` (doublon) comme un succès idempotent sur les inserts.
   - Préserve toute nouvelle opération ajoutée pendant le flush.
   - Backoff exponentiel borné : `[2s, 5s, 10s, 20s, 30s]`.
4. **Synchronisation automatique multi-déclencheurs** (`App.tsx` + `metricsService.ts`) :
   - Événements `online`, `focus`, `visibilitychange`, `focusflow:wake` (réveil OS Electron), `focusflow:remote-synced`.
   - Abonnement **Supabase Realtime** (`postgres_changes` sur `tasks`, `sessions`, `user_settings`, debouncé à `350 ms`).
   - Polling léger toutes les `20 s` lorsque l'onglet est visible et en ligne, et au changement d'onglet.
   - Comparaison par snapshot JSON pour éviter les re-renders inutiles.

### 4. Notifications multi-plateformes

Pour garantir que la fin d'un Pomodoro **et d'une pause** soit notifiée même lorsque l'utilisateur n'est pas dans l'application, `notificationService.ts` délègue l'alerte selon la plateforme :

| Priorité | Canal | Planification en arrière-plan |
| :--- | :--- | :--- |
| **1** | **Electron Desktop** (`window.focusflowDesktop`) | IPC `focusflow:schedule-notification` → `setTimeout` natif dans `electron/main.cjs` (`Notification` Windows) |
| **2** | **Service Worker PWA** (`public/sw-notifications.js`) | Message `SCHEDULE_TIMER_NOTIFICATION` → `TimestampTrigger` si supporté par le navigateur, sinon `setTimeout` dans le SW |
| **3** | **Web Notification API** | Fallback direct `new Notification()` si aucun Service Worker actif |

- **Annulation propre** : toute pause, réinitialisation, skip ou changement de mode appelle `cancelScheduledSessionNotification()`.
- **Déduplication anti-doublon** : chaque fin de session porte un tag unique `focusflow-complete-${endTimestamp}`. Il est tracé en mémoire + `localStorage` (`30` tags) côté web et dans un `Set` (`50` tags) côté Electron.
- **Événements notifiés** : démarrage de Pomodoro, fin de Pomodoro (avec titre de tâche active), fin de pause courte, fin de pause longue, tâche complétée, tâche abandonnée.

### 5. Coach IA hybride (Gemini + moteur local)

Accessible dans **`Stats > Historique`**, le Coach IA est un pipeline en 4 étapes :

```text
1. Collecte locale (metricsService.ts)
   └─ Lit immédiatement le cache local (sessions + tâches) : zéro attente Supabase
2. Pré-traitement déterministe (computeAnalyticsSummary)
   └─ Produit 16 métriques numériques anonymes (Privacy-by-Design)
3. Routage réseau
   ├─ Hors-ligne (ou erreur réseau) ──► buildLocalAIInsights()  [source: 'local']
   └─ En ligne ──► POST /api/ai-insights  (ou ${VITE_API_BASE_URL}/api/ai-insights sous Electron)
                   └─ gemini-4-hydrogen + ThinkingLevel.LOW + responseSchema JSON strict
4. Mise en cache & affichage
   └─ Sauvegardé dans focusflow_ai_insights_v1 (purgé au logout)
```

#### Confidentialité par construction (Privacy-by-Design)
**Aucun titre de tâche, aucune adresse e-mail et aucune session brute** n'est envoyé à Gemini. Seuls ces **16 indicateurs numériques agrégés** transitent :

```json
{
  "totalFocusSessions": 42,
  "completedFocusSessions": 37,
  "skippedOrResetSessions": 5,
  "successRatePercent": 88,
  "totalFocusHours": 15.4,
  "currentStreakDays": 6,
  "activeDaysLast14": 10,
  "peakHourWindow": "10h–12h",
  "completedTasksCount": 8,
  "abandonedTasksCount": 2,
  "pendingTasksCount": 3,
  "taskCompletionRatePercent": 80,
  "estimatedVsCompletedRatio": 1.12,
  "avgEstimatedCompleted": 2.0,
  "avgActualCompleted": 2.3,
  "avgEstimatedAbandoned": 4.0
}
```

#### Pédagogie sur le ratio réel / estimé
Tant côté **Gemini** (via le prompt et la description du `responseSchema`) que côté **moteur local** (`buildLocalAIInsights`), l'axe *Tâches & Estimation* compare concrètement la moyenne réalisée (`avgActualCompleted`) à la moyenne prévue (`avgEstimatedCompleted`) et le pourcentage correspondant (`estimatedVsCompletedRatio * 100`) :
- `> 1.15` → temps réel légèrement supérieur à l'estimation ;
- `< 0.85` → tâches terminées plus rapidement que prévu ;
- entre `0.85` et `1.15` → estimations bien calibrées.

#### Optimisations de latence
- `ThinkingLevel.LOW` sur `gemini-4-hydrogen` (réduit fortement le temps de réponse tout en conservant précision et qualité rédactionnelle).
- Instance client `GoogleGenAI` mise en cache en singleton par clé API.
- Lecture *local-first* dans `generateAIInsights()` (évite 2 appels Supabase bloquants avant l'appel IA).
- Résultat mis en cache dans `focusflow_ai_insights_v1` pour affichage immédiat au retour sur l'onglet.

#### Codes HTTP explicites de `/api/ai-insights`
Aucune erreur de configuration ou de quota n'est masquée silencieusement par le fallback local lorsque l'utilisateur est en ligne :
- `200` : JSON structuré valide (`regularityTitle/Body`, `tasksTitle/Body`, `recommendationTitle/Body`).
- `400` : corps JSON invalide ou `totalFocusSessions` manquant.
- `405` : méthode différente de `POST` / `OPTIONS` (Vercel).
- `502` : réponse vide/incomplète ou erreur amont Gemini.
- `503` : `GEMINI_API_KEY` absente côté serveur (message générique sans divulguer les variables d'environnement internes).
- `403` : origine CORS non autorisée.
- `413` : charge utile supérieure à `8 Ko`.
- `429` : limite de débit dépassée (`15` requêtes / minute par IP).

> **Note d'architecture importante** : `server/aiInsights.ts` (utilisé par Express) et `api/ai-insights.ts` (fonction Serverless Vercel) contiennent intentionnellement la même logique Gemini. Ce doublon est volontaire car le projet utilise `"type": "module"`, ce qui pose problème à Vercel pour résoudre des imports TypeScript relatifs sans extension hors du dossier `api/`.

### 6. Ambiances sonores réelles & hors-ligne

Implémentées dans `src/services/ambientSoundService.ts` et exposées depuis le sélecteur **Ambiance** de `FocusView.tsx` :

- **12 enregistrements réels stéréo** (CC0 / Domaine Public) hébergés localement dans `/public/audio/` :
  - **Tempête (`rain`)** : pluie battante et orage réel (`storm_heavy.mp3`, `storm_night.mp3`, `rain_window.mp3`) enrichis de vrais éclairs et coups de tonnerre aléatoires (`thunder_crack.mp3`, `thunder_roll.mp3`, `thunder_distant.mp3`).
  - **Salle de classe (`classroom`)** : voix et murmures réels de classe (`classroom_main.mp3`, `classroom_murmur.mp3`, `classroom_conv.mp3`).
  - **Bibliothèque (`library`)** : ambiances calmes stéréo `96 kbps` nettoyées (`library_room.mp3`, `library_hall.mp3`, `library_pages.mp3`).
- **Lecture infinie non répétitive** : fenêtrage à départs aléatoires et fondus enchaînés *equal-power* (`linearRampToValueAtTime` en 5 paliers, compatible Safari/iOS WebKit sans `setValueCurveAtTime`), accompagnés d'un limiteur doux (`DynamicsCompressorNode`).
- **Lecture en arrière-plan & écran verrouillé (iOS / Android)** : architecture hybride associant une piste principale sur élément `<audio>` HTML5 en boucle (résistant à la suspension d'`AudioContext`), la **Media Session API** (contrôles lecture/pause sur l'écran verrouillé synchronisés au minuteur) et `navigator.audioSession.type = 'playback'` (iOS 17+). Les couches Web Audio API enrichissent le mix dès que l'application est active et se resynchronisent au retour au premier plan.
- **Déverrouillage autoplay iOS/Chrome** : `unlock()` et `start()` sont exécutés de manière synchrone dès un clic utilisateur ou la touche `Espace`.
- **Aperçu & synchronisation minuteur** : possibilité de pré-écouter l'ambiance hors session ; pendant un bloc `focus` actif, la lecture se lance et s'arrête automatiquement avec le minuteur et reste continue lors de la navigation entre onglets.
- **Mise en cache PWA** : chargement paresseux à la sélection puis stockage persistant dans `ambient-audio-cache` (`CacheFirst`, `rangeRequests: true`).

### 7. Design sobre, responsive, popovers & animations GPU

- **Esthétique neutre à élévation unique** (`src/utils/themes.ts`, `src/index.css`) : mode sombre obsidienne (`#0A0A0C`) et mode clair porcelaine (`#F6F7F9`), bordures fines (`--ff-border`), contrôle segmenté des modes, cadran chronographe calibré à 60 graduations et listes plates séparées par `divide-y` (sans halos flous, pilules ni gradients décoratifs).
- **3 thèmes d'accent** : `Violet` (`#7C3AED`), `Nuit Émeraude` (`#10B981`), `Bleu Abysse` (`#3B82F6`), injectés via variables CSS `--ff-*`.
- **Typographie hiérarchisée** : `Plus Jakarta Sans` (`tabular-nums`) sur l'ensemble de l'interface ; `JetBrains Mono` strictement réservée aux touches clavier (`.ff-kbd`) et indices numériques compacts.
- **Responsive intégral & safe areas** : cadran proportionnel (`min(292px, 76vw)`), chiffres fluides (`clamp(44px, 12.5vw, 60px)`), formulaire de tâches adapté dès `360 px`, et respect de `env(safe-area-inset-*)` sur mobiles à encoche.
- **Popovers et modales viewport-aware (`createPortal`)** :
  - `HelpTooltip.tsx` : rendu dans `document.body`, double mesure `useLayoutEffect` + `ResizeObserver`, retournement automatique haut/bas, `originX` ancré au déclencheur et marge de sécurité `12 px`.
  - Sélecteur **Ambiance** (`FocusView.tsx`) : popover clamped via `createPortal` sur desktop/tablette (`>= 640 px`) et **bottom sheet** tactile avec voile assombri et barre de préhension sur mobile (`< 640 px`).
  - Guide iOS (`PWAInstallButton.tsx`) : modale portée dans `document.body` (fermeture au clic extérieur et touche `Escape`).
- **Animations fluides style Apple (GPU uniquement)** : courbes `--ff-ease-apple` et `--ff-ease-spring` animant exclusivement `transform` et `opacity` (`.ff-view-enter`, `.ff-popover-enter`, `.ff-sheet-enter`, `.ff-drawer-enter`, `.ff-modal-enter`, `.ff-toast-enter`, `.ff-press`), zéro dépendance externe, avec désactivation automatique sous `prefers-reduced-motion: reduce`.
- **Graphiques interactifs** (`StatsView.tsx`) : barres et courbe lissée Catmull-Rom/Bézier supportant le *scrubbing* continu à la souris et au doigt (`setPointerCapture`, `touch-none`), avec mesure dynamique par `ResizeObserver`.

---

## PWA & Service Worker

Configuré dans `vite.config.ts` via `vite-plugin-pwa` :

- **Stratégie de mise à jour** : `registerType: 'autoUpdate'`, manifest généré sous `/manifest.json` (`display: 'standalone'`).
- **Assets précachés** : `**/*.{js,css,html,ico,png,svg,woff,woff2}`.
- **Script personnalisé injecté** : `workbox.importScripts: ['/sw-notifications.js']`.
- **Exclusion critique des routes API** :
  - `navigateFallbackDenylist: [/^\/api\//]`
  - Règle `runtimeCaching` en **`NetworkOnly`** sur `/^\/api\/.*/i`
  *(garantit que le Service Worker ne met jamais en cache `/api/ai-insights` et ne renvoie jamais `index.html` sur une erreur API).*
- **Ambiances audio** : stratégie `CacheFirst` (`ambient-audio-cache`, `12` entrées, `rangeRequests: true`) sur `/^\/audio\/.*\.mp3(\?.*)?$/i`.
- **Polices Google** : stratégie `CacheFirst` (1 an).
- **Enregistrement conditionnel** (`src/main.tsx`) : activé uniquement sur `http:` / `https:` pour ne pas interférer avec le protocole `app://` d'Electron.
- **Installation** : bouton direct sur navigateurs Chromium (Edge/Chrome) et modale d'instructions *Partager → Sur l'écran d'accueil* sur Safari iOS (`PWAInstallButton.tsx`).

---

## Application Desktop Windows (Electron)

Configurée dans `electron/main.cjs`, `electron/preload.cjs` et `electron-builder.json` :

- **Protocole privilégié sécurisé `app://focusflow/index.html`** : sert `dist/` en conservant le support complet de `localStorage`, Fetch API et routage SPA (protégé contre le *path traversal*).
- **Sécurité Electron** : `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, ouverture des liens externes dans le navigateur système (`shell.openExternal`).
- **Instance unique** : `app.requestSingleInstanceLock()` ramène la fenêtre existante au premier plan.
- **Réveil système** : `powerMonitor` (`resume`, `unlock-screen`) déclenche `window.dispatchEvent(new Event('focusflow:wake'))` pour recaler immédiatement le minuteur et vider la file de sync.
- **Notifications natives** : `window.focusflowDesktop` expose `showNotification`, `scheduleNotification` et `cancelNotification` via IPC.
- **Important pour le Coach IA en desktop** : l'app Electron charge un protocole `app://` sans serveur `/api` local. Pour activer Gemini dans le `.exe`, vous **devez** renseigner `VITE_API_BASE_URL` (ex: `https://votre-app.vercel.app`) avant `npm run build:exe`.

### Sécurité & protection des données

- **API `/api/ai-insights` durcie** (`server.ts`, `server/aiInsights.ts`, `api/ai-insights.ts`) : liste blanche CORS (`ALLOWED_ORIGINS`, origine locale/`app://focusflow`/même hôte), limitation de débit (`15 req / min` par IP), taille maximale du corps JSON fixée à `8 Ko`, validation stricte par liste blanche des 16 métriques numériques (aucune propriété texte inconnue transmise à Gemini), en-têtes `X-Content-Type-Options: nosniff` / `Cache-Control: no-store` et messages d'erreur aseptisés.
- **En-têtes HTTP & référent** : `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` restrictive et `Cross-Origin-Opener-Policy: same-origin-allow-popups` (compatibles avec l'exécution en iframe).
- **Étanchéité inter-comptes** : lors d'une déconnexion explicite (`logout` ou `SIGNED_OUT`), toutes les clés locales liées au compte (tâches, sessions, réglages, file de synchro, état du minuteur, tags de notifications, cache IA) sont purgées et les notifications planifiées sont annulées, tout en préservant la tolérance hors-ligne sur simple coupure réseau.
- **Validation côté client** : bornage systématique des réglages (`sanitizeSettings`) et des tâches (`80` caractères max, `1..99` blocs), et vérification HTTPS (ou `localhost` en dev) de `VITE_API_BASE_URL`.
- **Electron & Service Worker** : confinement strict de la résolution de fichiers statiques (`DIST_DIR + path.sep`), restriction de navigation (`will-navigate`), notifications IPC via événements natifs (sans `executeJavaScript`), et validation des icônes/tags/horodatages dans `public/sw-notifications.js`.

---

## Variables d'environnement

Définies dans `.env.example` (ne jamais commiter de secrets dans le dépôt) :

| Variable | Portée | Obligatoire ? | Description |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | **Serveur uniquement** (`server/aiInsights.ts` & `api/ai-insights.ts`) | Pour le Coach IA Gemini | Clé API Gemini (ne **jamais** préfixer par `VITE_`). Le nom doit être exactement `GEMINI_API_KEY`. |
| `ALLOWED_ORIGINS` | **Serveur uniquement** (`server.ts` & `api/ai-insights.ts`) | Optionnel | Liste d'origines CORS additionnelles séparées par des virgules (ex: `https://mon-domaine.com`). |
| `VITE_SUPABASE_URL` | Client (Vite) | Pour Auth & Cloud Sync | URL du projet Supabase (si absent → mode local `localStorage`). |
| `VITE_SUPABASE_ANON_KEY` | Client (Vite) | Pour Auth & Cloud Sync | Clé publique anonyme Supabase (la sécurité repose sur les politiques RLS). |
| `VITE_API_BASE_URL` | Client (Vite) | Uniquement Desktop Electron | URL de base du backend hébergeant `/api/ai-insights` (ex: `https://focusflow-ten-khaki.vercel.app`, sans slash final). Doit utiliser HTTPS (ou HTTP sur `localhost`). |

---

## Installation, scripts & déploiement

### Prérequis
- Node.js `>= 20`
- npm `>= 10` (`.npmrc` contient `legacy-peer-deps=true` — **ne pas supprimer**)

### Démarrage local

```bash
# 1. Installer les dépendances
npm install

# 2. Copier et renseigner les variables d'environnement
cp .env.example .env

# 3. Lancer le serveur de développement (Express + Vite sur http://localhost:3000)
npm run dev
```

### Scripts disponibles (`package.json`)

| Script | Commande | Description |
| :--- | :--- | :--- |
| `npm run dev` | `tsx server.ts` | Serveur Express + Vite en mode développement (port `3000`) |
| `npm run lint` | `tsc --noEmit` | Vérification complète du typage TypeScript |
| `npm run build` | `vite build` | Compile le frontend et le Service Worker PWA dans `dist/` |
| `npm run start` | `node server.ts` | Lance le serveur Node.js en mode production (`NODE_ENV=production`) |
| `npm run preview` | `vite preview` | Prévisualise le build statique `dist/` |
| `npm run clean` | `rm -rf dist server.js` | Nettoie les artefacts de build |
| `npm run electron:dev` | `electron .` | Lance l'application Electron (après `npm run build` ou avec `ELECTRON_START_URL`) |
| `npm run build:exe` | `npm run build && electron-builder --win` | Génère l'installeur NSIS et le binaire portable Windows dans `dist-electron/` |

### Déploiement sur Vercel

1. Commande de build : `npm run build` · Dossier de sortie : `dist`.
2. Vercel détecte et déploie automatiquement `api/ai-insights.ts` sur `/api/ai-insights`.
3. Dans **Vercel → Settings → Environment Variables**, ajoutez :
   - `GEMINI_API_KEY` (cochée sur **Production** et **Preview** — sans préfixe ni suffixe)
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. **Piège fréquent** : après ajout ou renommage d'une variable d'environnement, déclenchez un **redéploiement sans cache** (`Redeploy` → décocher *Use existing Build Cache*).

---

## Guide de contribution & pièges connus (Humains & IA)

### Invariants à préserver impérativement
1. **Synchroniser `server/aiInsights.ts` et `api/ai-insights.ts`** : si vous modifiez le prompt, le modèle, `thinkingConfig` ou `responseSchema`, appliquez exactement le même changement dans les deux fichiers (ne pas réintroduire d'import relatif entre `api/` et `server/`).
2. **Ne jamais casser le fallback hors-ligne vs erreurs en ligne du Coach IA** :
   - Hors-ligne (`!isOnline()` ou erreur réseau) → `buildLocalAIInsights()`.
   - En ligne avec réponse HTTP d'erreur (`503`, `502`, `400`, non-JSON) → afficher explicitement l'erreur à l'utilisateur.
3. **Conserver `NetworkOnly` et `navigateFallbackDenylist` pour `/api/`** dans `vite.config.ts`.
4. **Ne jamais exposer `GEMINI_API_KEY` côté client** (pas de `VITE_GEMINI_API_KEY` dans le bundle).
5. **Passer systématiquement par `metricsService` et `authService`** pour toute lecture/écriture `localStorage` ou Supabase.
6. **Éviter `filter: blur()` et `drop-shadow` SVG** pour prévenir le banding sur les thèmes sombres ; réutiliser `hexToRgba()` de `src/utils/themes.ts`.
7. **Conserver `.npmrc` (`legacy-peer-deps=true`)** pour garantir des installations reproductibles.

### Où modifier quoi ? (Carte de navigation rapide)

| Besoin | Fichier(s) à consulter |
| :--- | :--- |
| Durée par défaut, calculs de stats, streaks, top jours | `src/services/metricsService.ts` |
| Logique de file hors-ligne, retries, fusion offline, Realtime | `src/services/metricsService.ts`, `src/App.tsx` |
| Prompt, modèle ou schéma JSON du Coach IA | `server/aiInsights.ts` **et** `api/ai-insights.ts` |
| Moteur de coaching local hors-ligne | `buildLocalAIInsights()` dans `src/services/metricsService.ts` |
| Précision du minuteur, cycles 4:1, Web Worker | `src/hooks/usePomodoroTimer.ts` |
| Notifications background (Web / PWA / Electron) | `src/services/notificationService.ts`, `public/sw-notifications.js`, `electron/main.cjs`, `electron/preload.cjs` |
| Connexion, inscription, maintien de session hors-ligne | `src/services/authService.ts`, `src/lib/supabase.ts`, `src/components/LoginScreen.tsx` |
| Palette de couleurs, mode sombre/clair, animations GPU | `src/utils/themes.ts`, `src/index.css` |
| Ambiances sonores infinies & pistes audio locales | `src/services/ambientSoundService.ts`, `public/audio/`, `src/components/FocusView.tsx` |
| Infobulles, popovers & bottom sheet mobile | `src/components/HelpTooltip.tsx`, `src/components/FocusView.tsx`, `src/components/PWAInstallButton.tsx` |
| Graphiques interactifs et scrubbing tactile | `src/components/StatsView.tsx` |
| Packaging Windows `.exe` | `electron-builder.json`, `electron/main.cjs`, `electron/preload.cjs` |

### Checklist avant commit / PR

```bash
npm run lint   # Doit passer avec 0 erreur (tsc --noEmit)
npm run build  # Doit compiler dist/ + manifest.json + sw.js sans erreur
```
