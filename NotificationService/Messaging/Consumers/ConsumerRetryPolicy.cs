namespace NotificationService.Messaging.Consumers;

public static class ConsumerRetryPolicy
{
    public static bool ShouldDeadLetter(Exception failure, int completedRetries, int retryLimit) =>
        failure is InvalidDataException or System.Text.Json.JsonException || completedRetries >= retryLimit;
}
