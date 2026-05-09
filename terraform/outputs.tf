output "api_url" {
  description = "Base URL for the deployed HTTP API."
  value       = aws_apigatewayv2_api.http.api_endpoint
}

output "items_table_name" {
  description = "DynamoDB table name for exam items and versions."
  value       = aws_dynamodb_table.items.name
}

output "audit_events_table_name" {
  description = "DynamoDB table name for item audit events."
  value       = aws_dynamodb_table.audit_events.name
}

output "lambda_function_name" {
  description = "Shared API Lambda function name."
  value       = aws_lambda_function.api.function_name
}
