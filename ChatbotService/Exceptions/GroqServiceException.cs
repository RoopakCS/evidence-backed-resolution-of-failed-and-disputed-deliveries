namespace ChatbotService.Exceptions;

/// <summary>
/// Represents a failure communicating with the Groq API without exposing sensitive provider details.
/// </summary>
public sealed class GroqServiceException : Exception
{
    public int StatusCode { get; }

    public bool IsRateLimited { get; }

    public bool IsTransient { get; }

    public string UserMessage { get; }

    public GroqServiceException(
        int statusCode,
        bool isRateLimited,
        bool isTransient,
        string userMessage,
        string internalMessage,
        Exception? innerException = null)
        : base(internalMessage, innerException)
    {
        StatusCode = statusCode;
        IsRateLimited = isRateLimited;
        IsTransient = isTransient;
        UserMessage = userMessage;
    }
}
