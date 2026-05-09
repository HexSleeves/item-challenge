terraform {
  required_version = ">= 1.6.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }

    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.4"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

locals {
  service_name = "item-challenge-${var.environment}"
}

# Primary item store.
#
# The composite primary key leaves room for item metadata plus version records in
# one table. Status and subject indexes support the list/filter routes without
# requiring a full table scan for the common access paths.
resource "aws_dynamodb_table" "items" {
  name         = "${local.service_name}-items"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "itemKey"
  range_key    = "recordKey"

  attribute {
    name = "itemKey"
    type = "S"
  }

  attribute {
    name = "recordKey"
    type = "S"
  }

  attribute {
    name = "statusKey"
    type = "S"
  }

  attribute {
    name = "statusUpdatedKey"
    type = "S"
  }

  attribute {
    name = "subjectKey"
    type = "S"
  }

  attribute {
    name = "subjectUpdatedKey"
    type = "S"
  }

  global_secondary_index {
    name            = "ItemsByStatus"
    hash_key        = "statusKey"
    range_key       = "statusUpdatedKey"
    projection_type = "ALL"
  }

  global_secondary_index {
    name            = "ItemsBySubject"
    hash_key        = "subjectKey"
    range_key       = "subjectUpdatedKey"
    projection_type = "ALL"
  }

  point_in_time_recovery {
    enabled = true
  }

  server_side_encryption {
    enabled = true
  }

  tags = {
    Service     = "item-challenge"
    Environment = var.environment
  }
}

# Append-only audit trail keyed by item id and event timestamp.
#
# Audit events live in a separate table so item reads stay simple and audit
# retention/query behavior can evolve without changing the primary item schema.
resource "aws_dynamodb_table" "audit_events" {
  name         = "${local.service_name}-audit-events"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "itemId"
  range_key    = "timestamp"

  attribute {
    name = "itemId"
    type = "S"
  }

  attribute {
    name = "timestamp"
    type = "N"
  }

  point_in_time_recovery {
    enabled = true
  }

  server_side_encryption {
    enabled = true
  }

  tags = {
    Service     = "item-challenge"
    Environment = var.environment
  }
}

data "aws_iam_policy_document" "lambda_assume_role" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "api_lambda" {
  name               = "${local.service_name}-api-lambda-role"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume_role.json
}

# Runtime permissions for the single API Lambda.
#
# DynamoDB access is scoped to the two application tables and item table indexes.
# CloudWatch permissions are limited to the pre-created Lambda log group.
data "aws_iam_policy_document" "api_lambda" {
  statement {
    actions = [
      "dynamodb:GetItem",
      "dynamodb:PutItem",
      "dynamodb:UpdateItem",
      "dynamodb:Query",
      "dynamodb:Scan",
      "dynamodb:TransactWriteItems"
    ]

    resources = [
      aws_dynamodb_table.items.arn,
      "${aws_dynamodb_table.items.arn}/index/*",
      aws_dynamodb_table.audit_events.arn
    ]
  }

  statement {
    actions = [
      "logs:CreateLogStream",
      "logs:PutLogEvents"
    ]

    resources = ["${aws_cloudwatch_log_group.api_lambda.arn}:*"]
  }
}

resource "aws_iam_role_policy" "api_lambda" {
  name   = "${local.service_name}-api-lambda-policy"
  role   = aws_iam_role.api_lambda.id
  policy = data.aws_iam_policy_document.api_lambda.json
}

resource "aws_cloudwatch_log_group" "api_lambda" {
  name              = "/aws/lambda/${local.service_name}-api"
  retention_in_days = 14
}

# Package the compiled TypeScript output. Run the project build before applying
# so ../dist contains lambda.js and its runtime dependencies.
data "archive_file" "lambda" {
  type        = "zip"
  source_dir  = "${path.module}/../dist"
  output_path = "${path.module}/${var.lambda_package_path}"
}

# One Lambda handles all HTTP routes. The application router branches on the API
# Gateway v2 route key, which keeps the infrastructure small for the challenge.
resource "aws_lambda_function" "api" {
  function_name    = "${local.service_name}-api"
  role             = aws_iam_role.api_lambda.arn
  runtime          = "nodejs22.x"
  handler          = "lambda.handler"
  filename         = data.archive_file.lambda.output_path
  source_code_hash = data.archive_file.lambda.output_base64sha256
  timeout          = 10
  memory_size      = 256

  environment {
    variables = {
      USE_DYNAMODB              = "true"
      DYNAMODB_TABLE_NAME       = aws_dynamodb_table.items.name
      DYNAMODB_AUDIT_TABLE_NAME = aws_dynamodb_table.audit_events.name
      NODE_OPTIONS              = "--enable-source-maps"
    }
  }

  depends_on = [
    aws_cloudwatch_log_group.api_lambda,
    aws_iam_role_policy.api_lambda
  ]
}

# Public HTTP API front door for the Lambda handler.
resource "aws_apigatewayv2_api" "http" {
  name          = "${local.service_name}-http-api"
  protocol_type = "HTTP"

  cors_configuration {
    allow_headers = ["content-type"]
    allow_methods = ["GET", "POST", "PUT", "OPTIONS"]
    allow_origins = ["*"]
    max_age       = 300
  }
}

# API Gateway v2 proxy integration forwards the original request shape to the
# Lambda handler, matching the event type used by src/lambda.ts.
resource "aws_apigatewayv2_integration" "lambda" {
  api_id                 = aws_apigatewayv2_api.http.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.api.invoke_arn
  payload_format_version = "2.0"
}

# Item collection and item detail routes.
resource "aws_apigatewayv2_route" "create_item" {
  api_id    = aws_apigatewayv2_api.http.id
  route_key = "POST /api/items"
  target    = "integrations/${aws_apigatewayv2_integration.lambda.id}"
}

resource "aws_apigatewayv2_route" "list_items" {
  api_id    = aws_apigatewayv2_api.http.id
  route_key = "GET /api/items"
  target    = "integrations/${aws_apigatewayv2_integration.lambda.id}"
}

resource "aws_apigatewayv2_route" "get_item" {
  api_id    = aws_apigatewayv2_api.http.id
  route_key = "GET /api/items/{id}"
  target    = "integrations/${aws_apigatewayv2_integration.lambda.id}"
}

# Mutation routes for the current item and additional immutable versions.
resource "aws_apigatewayv2_route" "update_item" {
  api_id    = aws_apigatewayv2_api.http.id
  route_key = "PUT /api/items/{id}"
  target    = "integrations/${aws_apigatewayv2_integration.lambda.id}"
}

resource "aws_apigatewayv2_route" "create_item_version" {
  api_id    = aws_apigatewayv2_api.http.id
  route_key = "POST /api/items/{id}/versions"
  target    = "integrations/${aws_apigatewayv2_integration.lambda.id}"
}

# Audit route reads from the separate audit_events table.
resource "aws_apigatewayv2_route" "get_item_audit" {
  api_id    = aws_apigatewayv2_api.http.id
  route_key = "GET /api/items/{id}/audit"
  target    = "integrations/${aws_apigatewayv2_integration.lambda.id}"
}

# $default keeps URLs short: routes are served directly at the API invoke URL.
resource "aws_apigatewayv2_stage" "default" {
  api_id      = aws_apigatewayv2_api.http.id
  name        = "$default"
  auto_deploy = true
}

# Allow this HTTP API, and only this HTTP API, to invoke the Lambda function.
resource "aws_lambda_permission" "api_gateway" {
  statement_id  = "AllowExecutionFromApiGateway"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.api.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.http.execution_arn}/*/*"
}
