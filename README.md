# Workout Tracker

Run locally:

```sh
sf dev
```

Deploy:

```sh
sf publish
```

For local development, select a named guest identity before starting the app:

```sh
sf auth as local-user
sf dev
```

Open the local URL shown by `sf dev`. Local guest identities can use the app
without Spacefast sign-in; hosted guests still see the normal Google sign-in
flow. Run `sf auth reset` to clear the selected local identity.

The starter app includes:

- `/`: a live todo list built with the platform kit (`@spacefast/zero/kit`).
- `/status`: a page that calls the capsule's `GET /api/status` endpoint.

`AGENTS.md` is the guide for coding agents working in this capsule.
