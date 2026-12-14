# Deployment steps

The site is static: `generator/` is plain HTML, CSS and JavaScript with no build step and no backend. It is served from a private S3 bucket through CloudFront at **https://inspection.elliscode.com**. DNS for `elliscode.com` is managed in Squarespace.

Everything below runs from the repo root with your own AWS credentials, in `us-east-1`. CloudFront only accepts certificates from `us-east-1`, so keep everything there. Nothing existing is modified. Every resource is new and named `inspection-*`.

| Resource | Name / value |
|---|---|
| ACM certificate | `inspection.elliscode.com` + `api.inspection.elliscode.com` |
| S3 bucket (private) | `inspection-elliscode-com` |
| CloudFront origin access control | `inspection-site` |
| CloudFront distribution | alias `inspection.elliscode.com` |

`api.inspection.elliscode.com` is only on the certificate, ready for a future API. Nothing serves it yet and it gets no DNS record here.

## 0. Set shell variables

```bash
export AWS_REGION=us-east-1
export ACCOUNT_ID=123456789012              # your account
export DOMAIN=inspection.elliscode.com
export BUCKET=inspection-elliscode-com      # S3 names are global: change it if it's taken
```

Tip: keep these exports, and the IDs you get in later steps, in `deploy/local/ids.env` (gitignored) and `source` it in each new terminal, so no step runs with an empty variable.

Filled-in copies of the templates go in `deploy/local/`, which is gitignored, so `deploy/` keeps its placeholders:

```bash
mkdir -p deploy/local
```

## 1. Certificate in ACM

Request one certificate for both names, validated by DNS:

```bash
aws acm request-certificate --region $AWS_REGION \
  --domain-name $DOMAIN \
  --subject-alternative-names api.$DOMAIN \
  --validation-method DNS \
  --key-algorithm RSA_2048 \
  --query CertificateArn --output text --no-cli-pager
```

```bash
export CERT_ARN=arn:aws:acm:us-east-1:...   # the ARN it printed
```

Print the two validation records. If the table is empty, wait ~10 seconds and run it again, because ACM takes a moment to generate them:

```bash
aws acm describe-certificate --certificate-arn $CERT_ARN --region $AWS_REGION \
  --query 'Certificate.DomainValidationOptions[].[DomainName,ResourceRecord.Name,ResourceRecord.Value]' \
  --output table --no-cli-pager
```

You get one row per name, something like:

```
inspection.elliscode.com      _3f2a....inspection.elliscode.com.      _9b1c....xxxxxxxx.acm-validations.aws.
api.inspection.elliscode.com  _7d4e....api.inspection.elliscode.com.  _2a8f....xxxxxxxx.acm-validations.aws.
```

## 2. Validation records in Squarespace

Squarespace → **Domains** → `elliscode.com` → **DNS** → **DNS Settings** → **Custom records** → **Add record**. Add **two** records, one per row from step 1:

| Field | Record 1 (`inspection`) | Record 2 (`api.inspection`) |
|---|---|---|
| Host | `_3f2a....inspection` | `_7d4e....api.inspection` |
| Type | `CNAME` | `CNAME` |
| TTL | default | default |
| Data | `_9b1c....xxxxxxxx.acm-validations.aws` | `_2a8f....xxxxxxxx.acm-validations.aws` |

- **Host** is the record `Name` **without** `.elliscode.com.` at the end, because Squarespace appends the domain.
- **Data** is the record `Value`. Drop the trailing dot if Squarespace rejects it.

Leave both records in place permanently. ACM uses them to auto-renew the certificate.

Wait for the certificate (usually a few minutes, sometimes up to 30):

```bash
aws acm wait certificate-validated --certificate-arn $CERT_ARN --region $AWS_REGION
```

If it times out, check each record with `dig +short _3f2a....inspection.elliscode.com CNAME`. The usual mistake is a doubled domain in the Host field (`...elliscode.com.elliscode.com`). The certificate only becomes `ISSUED` once **both** names validate.

## 3. S3 bucket

A private bucket. New buckets block all public access by default, and only CloudFront will be allowed to read it (step 5).

```bash
aws s3api create-bucket --bucket $BUCKET --region $AWS_REGION --no-cli-pager

# Belt and braces: make sure public access is blocked.
aws s3api put-public-access-block --bucket $BUCKET \
  --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true \
  --no-cli-pager
```

`us-east-1` is the one region where `create-bucket` takes no `--create-bucket-configuration`.

## 4. CloudFront distribution

### 4a. Origin access control

This lets CloudFront sign its requests to the private bucket:

```bash
aws cloudfront create-origin-access-control \
  --origin-access-control-config Name=inspection-site,Description="inspection.elliscode.com to S3",SigningProtocol=sigv4,SigningBehavior=always,OriginAccessControlOriginType=s3 \
  --query OriginAccessControl.Id --output text --no-cli-pager
```

```bash
export OAC_ID=E2XXXXXXXXXXXX   # the Id it printed
```

### 4b. Create the distribution

Fill in the template. `deploy/cloudfront-config.json` sets:

- HTTPS only, with HTTP redirected to HTTPS, and TLS 1.2 or newer.
- `index.html` as the root page.
- AWS's managed **CachingDisabled** cache policy (every request goes to S3, so releases need no invalidation) and **SecurityHeadersPolicy** response headers. To cache at the edge later, switch to **CachingOptimized** (`658327ea-f89d-4fab-a63d-7e88639e58f6`) and invalidate `/*` after each release.
- Price class 100 (US, Canada, Europe edge locations: the cheapest).

```bash
: "${BUCKET:?set BUCKET first (step 0)}" "${OAC_ID:?set OAC_ID first (step 4a)}" "${CERT_ARN:?set CERT_ARN first (step 1)}"
sed "s|CALLER_REFERENCE|inspection-$(date +%s)|; s|BUCKET_NAME|${BUCKET}|; s|OAC_ID|${OAC_ID}|; s|CERT_ARN|${CERT_ARN}|" \
  deploy/cloudfront-config.json > deploy/local/cloudfront-config.json

aws cloudfront create-distribution \
  --distribution-config file://deploy/local/cloudfront-config.json \
  --query 'Distribution.[Id,DomainName,Status]' --output text --no-cli-pager
```

```bash
export DISTRIBUTION_ID=EXXXXXXXXXXXXX            # the Id it printed
export CF_DOMAIN=dxxxxxxxxxxxxx.cloudfront.net   # the DomainName it printed
```

The distribution takes a few minutes to deploy. Carry on with step 5 meanwhile.

## 5. Let CloudFront read the bucket

The bucket policy allows only **this** distribution to read objects:

```bash
: "${BUCKET:?set BUCKET first (step 0)}" "${ACCOUNT_ID:?set ACCOUNT_ID first (step 0)}" "${DISTRIBUTION_ID:?set DISTRIBUTION_ID first (step 4b)}"
sed "s|BUCKET_NAME|${BUCKET}|; s|ACCOUNT_ID|${ACCOUNT_ID}|; s|DISTRIBUTION_ID|${DISTRIBUTION_ID}|" \
  deploy/bucket-policy.json > deploy/local/bucket-policy.json

aws s3api put-bucket-policy --bucket $BUCKET \
  --policy file://deploy/local/bucket-policy.json --no-cli-pager
```

The policy doesn't grant `s3:ListBucket`, so a missing page returns 403 rather than 404. That's intended: nobody can list the bucket's contents.

## 6. Upload the site

Save the two values `release.sh` needs, so later releases are one command:

```bash
: "${BUCKET:?set BUCKET first (step 0)}" "${DISTRIBUTION_ID:?set DISTRIBUTION_ID first (step 4b)}"
printf 'BUCKET=%s\nDISTRIBUTION_ID=%s\n' "$BUCKET" "$DISTRIBUTION_ID" > deploy/local/release.env
chmod +x release.sh
./release.sh
```

It syncs `generator/` to the bucket (`--delete` removes files you've deleted locally). With caching disabled in CloudFront there is no cache to clear.

Check the site on the CloudFront domain before DNS points at it. Wait for the distribution first:

```bash
aws cloudfront wait distribution-deployed --id $DISTRIBUTION_ID
curl -sI https://$CF_DOMAIN/ | head -5     # HTTP/2 200, content-type: text/html
```

## 7. Point inspection.elliscode.com at CloudFront in Squarespace

Add one more **Custom record**:

| Field | Value |
|---|---|
| Host | `inspection` |
| Type | `CNAME` |
| TTL | default |
| Data | `dxxxxxxxxxxxxx.cloudfront.net`: the `CF_DOMAIN` from step 4b |

Check it (DNS can take a few minutes):

```bash
dig +short inspection.elliscode.com                        # dxxxxxxxxxxxxx.cloudfront.net., then its IPs
curl -sI https://inspection.elliscode.com/ | head -5       # HTTP/2 200
curl -sI http://inspection.elliscode.com/ | head -3        # 301 to https
```

Then open https://inspection.elliscode.com in a browser and check that the form loads and the preview renders.

## Operating it

- **Release a change:** `./release.sh`. It uploads `generator/`; CloudFront's caching is disabled, so visitors get the new version on their next reload. If caching is turned back on (CachingOptimized), run `aws cloudfront create-invalidation --distribution-id $DISTRIBUTION_ID --paths "/*"` after each release. The first 1,000 invalidation paths per month are free.
- **What's public:** everything in `generator/` is world-readable once deployed. That includes `field-options.js`, the suggestion data built from the downloaded inspection reports: real facility comments and violation text, and the county office addresses and phone numbers. Inspection reports are public records, but check you're happy publishing that set.
- **Saved drafts belong to the address.** The browser keeps the draft per site, so a draft made in a local copy (`file://…/index.html`) does not show up on https://inspection.elliscode.com, and moving the site to another domain would leave drafts behind.
- **Cost:** for a handful of users this is pennies a month: S3 storage for ~2 MB plus CloudFront requests and transfer. ACM certificates used with CloudFront are free.
- **The future API:** the certificate already covers `api.inspection.elliscode.com`. When there's an API (API Gateway or a Lambda function URL behind CloudFront), use `$CERT_ARN` for its custom domain and add an `api.inspection` CNAME in Squarespace the same way as step 7. API Gateway regional endpoints need the certificate in the API's region, which is `us-east-1` here.

## Tearing it down

In this order. The distribution has to be disabled and finish deploying before it can be deleted.

```bash
# 1. Disable the distribution
aws cloudfront get-distribution-config --id $DISTRIBUTION_ID --output json --no-cli-pager > deploy/local/dist.json
ETAG=$(python3 -c "import json; print(json.load(open('deploy/local/dist.json'))['ETag'])")
python3 -c "import json; d=json.load(open('deploy/local/dist.json'))['DistributionConfig']; d['Enabled']=False; json.dump(d, open('deploy/local/dist-disabled.json','w'))"
aws cloudfront update-distribution --id $DISTRIBUTION_ID --if-match $ETAG \
  --distribution-config file://deploy/local/dist-disabled.json --no-cli-pager
aws cloudfront wait distribution-deployed --id $DISTRIBUTION_ID

# 2. Delete it, then the origin access control
ETAG=$(aws cloudfront get-distribution --id $DISTRIBUTION_ID --query ETag --output text)
aws cloudfront delete-distribution --id $DISTRIBUTION_ID --if-match $ETAG
ETAG=$(aws cloudfront get-origin-access-control --id $OAC_ID --query ETag --output text)
aws cloudfront delete-origin-access-control --id $OAC_ID --if-match $ETAG

# 3. Empty and delete the bucket
aws s3 rm s3://$BUCKET --recursive
aws s3api delete-bucket --bucket $BUCKET

# 4. Delete the certificate (only once nothing uses it)
aws acm delete-certificate --certificate-arn $CERT_ARN --region $AWS_REGION
```

Then remove the `inspection` CNAME from Squarespace. If you delete the certificate, also remove its two validation CNAMEs.
