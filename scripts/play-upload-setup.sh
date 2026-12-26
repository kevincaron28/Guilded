#!/usr/bin/env bash
# One-time Google setup for "Trash Pull to Google Play" (docs/plans/TRASH_PULL_PLAY_UPLOAD.md). Paste it in Google Cloud Shell,
# signed in as the owner of the Trash Pull Cloud project. Running it again changes nothing that is already there.
#
# It makes an upload account with no key and no rights in Google Cloud, and lets one thing sign in as it: the file
# trash-pull-play-upload.yml on the main branch of kevincaron28/Guilded, started by hand. Play Console then gives that
# account testing rights for Trash Pull (the script prints the address to invite).
set -euo pipefail

NUMBER=741995570686
ACCOUNT=trash-pull-upload
POOL=github
PROVIDER=guilded-play-upload
REPOSITORY_ID=1385155504
OWNER_ID=264472147
WORKFLOW=kevincaron28/Guilded/.github/workflows/trash-pull-play-upload.yml@refs/heads/main

PROJECT=$(gcloud projects describe "$NUMBER" --format='value(projectId)')
EMAIL="$ACCOUNT@$PROJECT.iam.gserviceaccount.com"
run() { gcloud "$@" --project="$PROJECT" --quiet; }

echo "1/4 Turning on the free Google services in $PROJECT"
run services enable androidpublisher.googleapis.com iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com cloudresourcemanager.googleapis.com

echo "2/4 The upload account"
run iam service-accounts describe "$EMAIL" >/dev/null 2>&1 ||
  run iam service-accounts create "$ACCOUNT" --display-name="Trash Pull uploads to Google Play"

echo "3/4 Trusting the one workflow (this condition holds for everything that signs in through the pool)"
run iam workload-identity-pools describe "$POOL" --location=global >/dev/null 2>&1 ||
  run iam workload-identity-pools create "$POOL" --location=global --display-name="GitHub"
CONDITION="assertion.repository_id=='$REPOSITORY_ID' && assertion.repository_owner_id=='$OWNER_ID' && assertion.event_name=='workflow_dispatch' && assertion.workflow_ref=='$WORKFLOW'"
VERB=create-oidc
if run iam workload-identity-pools providers describe "$PROVIDER" --location=global --workload-identity-pool="$POOL" >/dev/null 2>&1; then VERB=update-oidc; fi
run iam workload-identity-pools providers "$VERB" "$PROVIDER" --location=global --workload-identity-pool="$POOL" \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id" \
  --attribute-condition="$CONDITION"

echo "4/4 Letting it sign in as the upload account"
bound=
for _ in 1 2 3 4 5 6; do # a new account can take a few seconds to exist everywhere
  if run iam service-accounts add-iam-policy-binding "$EMAIL" --role=roles/iam.workloadIdentityUser \
    --member="principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/$POOL/attribute.repository_id/$REPOSITORY_ID" >/dev/null; then bound=yes; break; fi
  sleep 5
done
[ -n "$bound" ] || { echo "Google did not accept the last step. Run this again in a minute."; exit 1; }

echo
echo "Done. Invite this address in Play Console (Users and permissions), for Trash Pull only:"
echo "  $EMAIL"
