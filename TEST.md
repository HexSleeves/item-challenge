# Testing

## Start the server

```bash
pnpm dev
```

## Create an item

```bash
curl -s -X POST http://localhost:3000/api/items \
  -H "Content-Type: application/json" \
  -d @samples/sample-item.json | jq .
```

Copy the `id` from the response and export it:

```bash
export ID="<paste-id-here>"
```

## Exercise each endpoint

```bash
# Get the item
curl -s http://localhost:3000/api/items/$ID | jq .

# Update status
curl -s -X PUT http://localhost:3000/api/items/$ID \
  -H "Content-Type: application/json" \
  -d '{"metadata": {"status": "review"}}' | jq .

# Create an explicit version snapshot
curl -s -X POST http://localhost:3000/api/items/$ID/versions | jq .

# Read the audit trail
curl -s http://localhost:3000/api/items/$ID/audit | jq .

# List items (with optional filters)
curl -s "http://localhost:3000/api/items?limit=5" | jq .
curl -s "http://localhost:3000/api/items?status=review" | jq .
curl -s "http://localhost:3000/api/items?subject=AP%20Biology" | jq .
```

## Run the test suite

```bash
pnpm test
```
