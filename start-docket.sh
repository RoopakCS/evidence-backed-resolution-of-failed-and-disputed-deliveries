#!/bin/bash

set -e

ROOT="/home/basil/Docket"

echo "Starting all Docket services..."

start_service() {
    local service="$1"
    local port="$2"

    echo "Starting $service on port $port..."

    cd "$ROOT/$service"

    ASPNETCORE_URLS="http://0.0.0.0:$port" \
    dotnet run --no-launch-profile &
}

start_service "IdentityService" 5000
start_service "ShipmentManagementService" 5001
start_service "DeliveryAttemptService" 5002
start_service "TicketManagementService" 5003
start_service "ChatbotService" 5004
start_service "NotificationService" 5005

echo "All 6 Docket services launched successfully."

wait
