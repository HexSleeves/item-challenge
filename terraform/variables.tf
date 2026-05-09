variable "aws_region" {
  description = "AWS region for all resources."
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Deployment environment name."
  type        = string
  default     = "dev"
}

variable "lambda_package_path" {
  description = "Path where Terraform writes the zipped Lambda build artifact."
  type        = string
  default     = ".build/lambda.zip"
}
