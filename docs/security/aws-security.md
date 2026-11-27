# AWS Free-Tier Cloud Security (`infra/template.yaml`)

StockShield hardens every AWS service deployed by AWS SAM while staying strictly aligned with AWS Free Tier limits (zero NAT Gateways, zero RDS Proxy, zero Application Load Balancers, zero EC2 instances, and zero paid security add-ons enabled by default).

## 1. Network & Database Isolation

- **Private VPC**: `StockShieldDatabase` (`db.t4g.micro`, PostgreSQL 16.4, `StorageEncrypted: true`, `PubliclyAccessible: false`) sits inside isolated `PrivateSubnetA` and `PrivateSubnetB`.
- **Least-Privilege Security Groups**: `RdsSecurityGroup` accepts TCP port `5432` **only** from `LambdaSecurityGroup`.
- **TLS Enforcement**: `ApiFunction` and `ExpiryWorkerFunction` connect to RDS with `?sslmode=require` appended to `DATABASE_URL`.
- **Zero-Cost S3 Gateway Endpoint**: `S3GatewayEndpoint` (`VpcEndpointType: Gateway`, `$0/hour`) routes private Lambda-to-S3 traffic over the AWS backbone without NAT Gateway fees.

## 2. IAM, Secrets & Encryption at Rest/Transit

- **Secrets Manager**: RDS master credentials (`DatabaseCredentialsSecret`) and JWT signing key (`JwtSigningSecret`) are auto-generated and injected via dynamic CloudFormation Secrets Manager references rather than hardcoded values.
- **Scoped IAM Policies**:
  - `ApiFunction`: `s3:GetObject` and `s3:PutObject` scoped strictly to `${ReportsBucket.Arn}/*`, `sns:Publish` scoped to `AlertsTopic`, and `sqs:SendMessage` scoped to `BackgroundJobsQueue`.
  - `ExpiryWorkerFunction`: `sns:Publish` scoped strictly to `AlertsTopic`.
- **Private S3 Bucket + Policy**: `ReportsBucket` blocks all public ACLs/policies, defaults to `AES256`, expires reports after 90 days, and enforces `ReportsBucketPolicy` denying insecure HTTP (`aws:SecureTransport: false`) and unencrypted `s3:PutObject` uploads.
- **SNS & SQS Encryption**: `AlertsTopic` uses `alias/aws/sns` KMS encryption and enforces TLS via `AlertsTopicPolicy`; `BackgroundJobsQueue` and `BackgroundJobsDLQ` enable `SqsManagedSseEnabled: true`.

## 3. Edge Throttling & Monitoring

- **HTTP API Gateway**: Configured with `ThrottlingBurstLimit: 50`, `ThrottlingRateLimit: 25`, structured JSON access logs (`HttpApiAccessLogGroup`, 14-day retention), and explicit origin/method/header CORS allowlists.
- **CloudWatch Security Alarms**:
  - `SecurityAnomalyMetricFilter` + `SecurityAnomalyAlarm`: Alerts `AlertsTopic` when 15+ authentication failures, invalid tokens, rate-limit events, or RBAC denials occur within 5 minutes.
  - `SuspiciousStockMetricFilter` + `SuspiciousStockAlarm`: Alerts when 3+ high-risk stock movements are recorded within 5 minutes.
  - `ApiErrorAlarm` & `StockShieldMonthlyBudget`: Alerts on Lambda runtime errors and 80%/100% of `MonthlyBudgetLimitUSD`.
- **Optional Paid Add-Ons**: AWS WAFv2, Amazon GuardDuty, and AWS Security Hub are intentionally excluded from default Free-Tier provisioning and can be enabled via separate stack overlays if compliance requires them.
