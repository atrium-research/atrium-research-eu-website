# syntax=docker/dockerfile:1

# exact versions resolved from the `devEngines` ranges in package.json.
ARG NODE_VERSION
ARG PNPM_VERSION

# using alpine base image to avoid `sharp` memory leaks.
# @see https://sharp.pixelplumbing.com/install#linux-memory-allocator

# base
FROM node:${NODE_VERSION:?required}-alpine AS base

ARG PNPM_VERSION

ENV PNPM_HOME="/pnpm"
ENV PATH="${PNPM_HOME}/bin:${PATH}"
RUN npm install --global "pnpm@${PNPM_VERSION:?required}"

RUN mkdir /app && chown -R node:node /app
WORKDIR /app

USER node

COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./

# node.js is provided by the base image.
ENV PNPM_CONFIG_RUNTIME=false

RUN pnpm fetch --prod
RUN pnpm install --frozen-lockfile --ignore-scripts --offline --prod

# build
FROM base AS build

RUN pnpm fetch --dev

COPY --chown=node:node ./ ./

# astro assets cache
COPY --chown=node:node ./node_modules/.astro ./node_modules/.astro

ARG PUBLIC_APP_BASE_PATH
ARG PUBLIC_APP_BASE_URL
ARG PUBLIC_BOTS
ARG PUBLIC_GOOGLE_SITE_VERIFICATION
ARG PUBLIC_KEYSTATIC_GITHUB_APP_SLUG
ARG PUBLIC_KEYSTATIC_GITHUB_REPO_NAME
ARG PUBLIC_KEYSTATIC_GITHUB_REPO_OWNER
ARG PUBLIC_KEYSTATIC_MODE
ARG PUBLIC_MATOMO_BASE_URL
ARG PUBLIC_MATOMO_ID
ARG PUBLIC_REDMINE_ID
ARG PUBLIC_SSHOC_API_BASE_URL
ARG PUBLIC_SSHOC_BASE_URL

# disable validation for runtime environment variables
ENV ENV_VALIDATION=public

RUN pnpm install --frozen-lockfile --offline

ENV NODE_ENV=production

RUN --mount=type=secret,id=KEYSTATIC_GITHUB_CLIENT_ID,uid=1000 \
		--mount=type=secret,id=KEYSTATIC_GITHUB_CLIENT_SECRET,uid=1000 \
		--mount=type=secret,id=KEYSTATIC_SECRET,uid=1000 \
		--mount=type=secret,id=ZENODO_API_ACCESS_TOKEN,uid=1000 \
			KEYSTATIC_GITHUB_CLIENT_ID=$(cat /run/secrets/KEYSTATIC_GITHUB_CLIENT_ID) \
			KEYSTATIC_GITHUB_CLIENT_SECRET=$(cat /run/secrets/KEYSTATIC_GITHUB_CLIENT_SECRET) \
			KEYSTATIC_SECRET=$(cat /run/secrets/KEYSTATIC_SECRET) \
			ZENODO_API_ACCESS_TOKEN=$(cat /run/secrets/ZENODO_API_ACCESS_TOKEN) \
		pnpm run build

# remove original images which are only used as input for astro's image optimisation.
RUN node ./scripts/prune-assets.ts

# astro assets cache, exported in ci (`--target astro-cache --output type=local`) to persist it
# between deployments.
FROM scratch AS astro-cache

COPY --from=build /app/node_modules/.astro /

# serve
FROM node:${NODE_VERSION}-alpine AS serve

RUN mkdir /app && chown -R node:node /app
WORKDIR /app

USER node

# Ensure content for pages which are not prerendered are included.
COPY --from=build --chown=node:node /app/content/en/pages/publications ./content/en/pages/publications
COPY --from=build --chown=node:node /app/content/en/pages/services ./content/en/pages/services
COPY --from=build --chown=node:node /app/content/en/pages/workflows ./content/en/pages/workflows
COPY --from=build --chown=node:node /app/content/en/navigation ./content/en/navigation
COPY --from=build --chown=node:node /app/content/en/metadata ./content/en/metadata
COPY --from=build --chown=node:node /app/content/en/social-media ./content/en/social-media

COPY --from=base --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

EXPOSE 3000

CMD [ "node", "./server/entry.mjs" ]
