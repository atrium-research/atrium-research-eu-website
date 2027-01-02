# atrium website

project website for the atrium project. deployed at<https://atrium-research.eu>.

## how to run

prerequisites:

- [node.js 26.x](https://nodejs.org/en/download)
- [pnpm 12.x](https://pnpm.io/installation)

> [!TIP]
>
> you can use `pnpm` to install the required node.js version with
> `pnpm runtime set node 26 --global`

set required environment variables in `.env.local`:

```bash
cp .env.local.example .env.local
```

also, set environment variables required by [validation](./.github/workflows/validate.yml) and
[deployment](./.github/workflows/build-deploy.yml) github actions. use
["variables"](https://github.com/atrium-research/atrium-research-eu-website/settings/variables/actions)
for every environment variable prefixed with `PUBLIC_`, and
["secrets"](https://github.com/atrium-research/atrium-research-eu-website/settings/secrets/actions)
for all others.

the default template accepts the following variables:

- `PUBLIC_REDMINE_ID` (required): service issue for this application in the acdh-ch
  [redmine](https://redmine.acdh.oeaw.ac.at) issue tracker.
- `PUBLIC_APP_BASE_URL` (required): the base url for this application. the default of
  "http://localhost:3000" should be fine for local development.
- `PUBLIC_APP_BASE_PATH` (optional): set this when deploying to a path other than "/".
- `PUBLIC_BOTS` (required): whether this website can be indexed by web crawlers like the google bot.
  supported values are "disabled" and "enabled", defaults to "disabled".
- `PUBLIC_MATOMO_BASE_URL` and `PUBLIC_MATOMO_ID` (optional): set these to support client-side
  analytics with matomo.
- `PUBLIC_GOOGLE_SITE_VERIFICATION` (optional): set this to verify site ownership for google search
  console.
- `ENV_VALIDATION` (optional): whether environment variables should be validated. supported values
  are "disabled", "enabled" and "public" (only validate public variables, which can be useful in a
  docker build context to avoid having to pass secrets to `docker build`), defaults to "enabled".

when adding new environment variables, don't forget to add them to `.env.local.example` as well.

install dependencies:

```bash
pnpm install
```

run a development server on <http://localhost:3000>:

```bash
pnpm run dev
```

> [!TIP]
>
> this template supports developing in containers. when opening the project in your editor, you
> should be prompted to re-open it in a devcontainer.

## how to edit content

use the admin ui at <http://localhost:3000/admin> when developing locally (this will save changes to
the filesystem), or at <https://atrium-research.eu/admin> (this will commit changes to the github
repository).

content is managed with [`@acdh-oeaw/cms`](https://github.com/acdh-oeaw/cms). the schema is in
[`src/cms/config.ts`](./src/cms/config.ts). images and files are in `content/media`, and should be
re-used: choose an existing image from the media library instead of uploading it again.

validate all content with:

```bash
pnpm run content:check
```

### how to set up the deployed admin ui

the build needs no credentials. the deployed server needs a
[github app](https://docs.github.com/en/apps/creating-github-apps), which is installed in the
content repository:

- repository permission: "contents: read and write"
- callback url: `<PUBLIC_APP_BASE_URL>/api/cms/auth/callback`
- webhook: active, with the url `<PUBLIC_APP_BASE_URL>/api/webhooks/github`, the content type
  "application/json", and the secret in `CMS_GITHUB_WEBHOOK_SECRET`. subscribe to the "push" event.
  this is optional: without it, content which is pushed to github directly, instead of published in
  the admin ui, is only visible after a deployment.
- if the `main` branch is protected, the app must be allowed to bypass the rules, because publishing
  pushes to it directly

see the
[documentation of the cms](https://github.com/acdh-oeaw/cms/blob/main/packages/cms/docs/layers.md)
for details.

the server also needs the following environment variables at runtime:

- `CMS_STORAGE`: "github".
- `CMS_GITHUB_REPOSITORY`: "atrium-research/atrium-research-eu-website".
- `CMS_GITHUB_BRANCH` (optional): the branch with the published content, defaults to "main".
- `CMS_GITHUB_APP_ID`, `CMS_GITHUB_APP_INSTALLATION_ID`, `CMS_GITHUB_APP_PRIVATE_KEY`. the private
  key is the content of the `.pem` file, including line breaks.
- `CMS_GITHUB_CLIENT_ID`, `CMS_GITHUB_CLIENT_SECRET`.
- `CMS_GITHUB_WEBHOOK_SECRET` (optional): at least 32 random characters, see above.
- `CMS_SESSION_SECRET`: at least 32 random characters.

the deployment passes github actions secrets, and variables, to the server when their name has the
prefix `K8S_SECRET_`, e.g. `K8S_SECRET_CMS_STORAGE`. `CMS_STORAGE` and `CMS_GITHUB_REPOSITORY` must
be variables, not secrets: github removes job outputs which contain the value of a secret, e.g. the
name of the docker image.

users with the "maintain" or "admin" role in the repository can publish, users with the "write" role
can only save drafts.
