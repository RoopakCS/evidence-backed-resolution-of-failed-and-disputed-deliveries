using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using DeliveryAttemptService.Configuration;
using DeliveryAttemptService.DTOs.Requests;
using DeliveryAttemptService.DTOs.Responses;
using DeliveryAttemptService.Exceptions;
using DeliveryAttemptService.Models;
using DeliveryAttemptService.Repositories.Interfaces;
using DeliveryAttemptService.Services.Interfaces;
using DeliveryAttemptService.Services.Mapping;
using Microsoft.Extensions.Options;

namespace DeliveryAttemptService.Services.Implementations;

public class EvidenceService : IEvidenceService
{
    private const string DeliveryTypeAuthenticated = "authenticated";
    private static readonly HashSet<string> AllowedMediaTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "image/jpeg",
        "image/jpg",
        "image/png",
        "image/webp",
        "image/heic",
        "image/heif",
        "video/mp4",
        "video/webm",
        "video/quicktime",
        "audio/mp4",
        "audio/webm",
        "audio/mpeg",
        "audio/ogg",
        "audio/wav"
    };

    private readonly IDeliveryAttemptRepository _attempts;
    private readonly IShipmentOwnershipVerifier _ownershipVerifier;
    private readonly HttpClient _httpClient;
    private readonly EvidenceStorageSettings _storage;

    public EvidenceService(
        IDeliveryAttemptRepository attempts,
        IShipmentOwnershipVerifier ownershipVerifier,
        HttpClient httpClient,
        IOptions<EvidenceStorageSettings> storageOptions)
    {
        _attempts = attempts;
        _ownershipVerifier = ownershipVerifier;
        _httpClient = httpClient;
        _storage = storageOptions.Value;
    }

    public async Task<CreateEvidenceUploadUrlResponse> CreateUploadUrlAsync(
        Guid driverId,
        CreateEvidenceUploadUrlRequest request,
        CancellationToken ct = default)
    {
        EnsureCloudinaryConfigured();

        var attempt = await _attempts.GetAttemptByIdAsync(request.AttemptId, includeEvidence: false, ct)
            ?? throw new ServiceException(StatusCodes.Status404NotFound, "Delivery attempt not found.");

        if (attempt.DriverId != driverId)
        {
            throw new ServiceException(
                StatusCodes.Status403Forbidden,
                "You can only upload evidence for your own delivery attempts.");
        }

        if (attempt.SubmissionStatus != AttemptSubmissionStatus.Draft) throw new ServiceException(409, "Submitted evidence is immutable.");
        if (request.Latitude.HasValue != request.Longitude.HasValue)
            throw new ServiceException(400, "Capture coordinates must include both latitude and longitude.");
        var previous = request.CaptureId.HasValue
            ? (await _attempts.GetEvidenceByAttemptIdAsync(attempt.Id, ct)).SingleOrDefault(e => e.CaptureId == request.CaptureId)
            : null;
        if (previous is not null && (previous.MediaType != request.MediaType || previous.FileSize != request.FileSize || previous.EvidenceType != request.EvidenceType))
            throw new ServiceException(409, "Capture identity already belongs to different evidence.");
        if (request.EvidenceType == Models.Enums.EvidenceType.Signature && request.MediaType != "image/png")
            throw new ServiceException(400, "Signatures must be captured as PNG images.");
        var evidenceId = previous?.Id ?? Guid.NewGuid();
        if (previous?.DeletionRequested == true) throw new ServiceException(409, "Finish removing this temporary capture before reusing it.");
        var mediaType = request.MediaType.Trim();
        if (!AllowedMediaTypes.Contains(mediaType))
        {
            throw new ServiceException(
                StatusCodes.Status400BadRequest,
                $"MediaType '{mediaType}' is not allowed. Only in-app captured image, video, or audio media types are permitted.");
        }

        if (!Enum.IsDefined(request.EvidenceType))
        {
            throw new ServiceException(
                StatusCodes.Status400BadRequest,
                "EvidenceType is invalid.");
        }

        var resourceType = ResolveResourceType(mediaType);
        var safeFileName = SanitizeFileName(request.FileName);
        var publicIdSegment = resourceType == "raw"
            ? safeFileName
            : Path.GetFileNameWithoutExtension(safeFileName);
        if (string.IsNullOrWhiteSpace(publicIdSegment))
            publicIdSegment = "evidence";

        var folder = _storage.Folder.Trim('/');
        var objectKey = string.IsNullOrEmpty(folder)
            ? $"attempts/{attempt.Id}/{evidenceId}-{publicIdSegment}"
            : $"{folder}/attempts/{attempt.Id}/{evidenceId}-{publicIdSegment}";

        objectKey = previous?.ObjectKey ?? objectKey;
        var now = DateTime.UtcNow;
        var expiration = now.AddMinutes(_storage.UploadUrlExpiryMinutes);
        var timestamp = new DateTimeOffset(now).ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);

        var signedParams = new SortedDictionary<string, string>(StringComparer.Ordinal)
        {
            ["overwrite"] = "false",
            ["public_id"] = objectKey,
            ["timestamp"] = timestamp,
            ["type"] = DeliveryTypeAuthenticated
        };
        var allowedFormat = Path.GetExtension(safeFileName).TrimStart('.').ToLowerInvariant();
        if (allowedFormat.Length > 0 && allowedFormat.All(char.IsAsciiLetterOrDigit))
            signedParams["allowed_formats"] = allowedFormat;
        var signature = SignCloudinaryParams(signedParams, _storage.ApiSecret);

        var evidence = previous ?? new Evidence
        {
            Id = evidenceId,
            CaptureId = request.CaptureId,
            AttemptId = attempt.Id,
            ObjectKey = objectKey,
            ContentHash = string.Empty,
            MediaType = mediaType,
            FileSize = request.FileSize,
            UploadedAt = now,
            CapturedAt = request.CapturedAt ?? attempt.CapturedAt,
            Latitude = request.Latitude ?? attempt.Latitude,
            Longitude = request.Longitude ?? attempt.Longitude,
            EvidenceType = request.EvidenceType,
            CreatedByDriverId = driverId,
            IsConfirmed = false
        };

        if (previous is null) await _attempts.AddEvidenceAsync(evidence, ct);
        await _attempts.SaveChangesAsync(ct);

        var uploadUrl = $"https://api.cloudinary.com/v1_1/{Uri.EscapeDataString(_storage.CloudName)}/{resourceType}/upload";

        return new CreateEvidenceUploadUrlResponse
        {
            EvidenceId = evidence.Id,
            UploadUrl = uploadUrl,
            ObjectKey = objectKey,
            Expiration = expiration,
            UploadMethod = "POST",
            RequiredUploadHeaders = new Dictionary<string, string>(),
            // Return the exact signed parameter set so clients do not have to add options.
            UploadFormFields = new Dictionary<string, string>(signedParams)
            {
                ["api_key"] = _storage.ApiKey,
                ["signature"] = signature
            }
        };
    }

    public async Task<EvidenceResponse> ConfirmUploadAsync(
        Guid driverId,
        ConfirmEvidenceUploadRequest request,
        CancellationToken ct = default)
    {
        EnsureCloudinaryConfigured();

        var evidence = await _attempts.GetEvidenceByIdAsync(request.EvidenceId, ct)
            ?? throw new ServiceException(StatusCodes.Status404NotFound, "Evidence record not found.");

        if (evidence.CreatedByDriverId != driverId)
        {
            throw new ServiceException(
                StatusCodes.Status403Forbidden,
                "You can only confirm evidence you initiated.");
        }

        var normalizedHash = request.ContentHash.Trim().ToLowerInvariant();
        var attempt = await _attempts.GetAttemptByIdAsync(evidence.AttemptId, includeEvidence: false, ct)
            ?? throw new ServiceException(404, "Delivery attempt not found.");
        if (attempt.SubmissionStatus != AttemptSubmissionStatus.Draft) throw new ServiceException(409, "Submitted evidence is immutable.");
        if (evidence.DeletionRequested) throw new ServiceException(409, "This evidence is pending deletion.");
        if (normalizedHash.Length != 64 || normalizedHash.Any(c => !Uri.IsHexDigit(c)))
        {
            throw new ServiceException(
                StatusCodes.Status400BadRequest,
                "ContentHash must be a 64-character SHA-256 hex string.");
        }

        if (evidence.IsConfirmed)
        {
            if (string.Equals(evidence.ContentHash, normalizedHash, StringComparison.OrdinalIgnoreCase))
            {
                var existingDownloadUrl = BuildSignedDownloadUrl(
                    evidence,
                    DateTime.UtcNow.AddMinutes(_storage.DownloadUrlExpiryMinutes));
                return AttemptMapper.ToResponse(evidence, existingDownloadUrl);
            }

            throw new ServiceException(
                StatusCodes.Status409Conflict,
                "Evidence upload has already been confirmed with a different content hash.");
        }

        if (request.UploadConfirmation)
        {
            var verificationUrl = BuildSignedDownloadUrl(evidence, DateTime.UtcNow.AddMinutes(5));
            using var response = await _httpClient.GetAsync(
                verificationUrl,
                HttpCompletionOption.ResponseHeadersRead,
                ct);

            if (response.StatusCode == HttpStatusCode.NotFound)
            {
                throw new ServiceException(
                    StatusCodes.Status409Conflict,
                    "The evidence object has not been uploaded to storage.");
            }

            if (!response.IsSuccessStatusCode)
            {
                throw new ServiceException(
                    StatusCodes.Status502BadGateway,
                    $"Failed to verify uploaded evidence in Cloudinary (HTTP {(int)response.StatusCode}).");
            }

            await using var stream = await response.Content.ReadAsStreamAsync(ct);
            var (actualSize, actualHash) = await ComputeSizeAndSha256Async(stream, ct);

            if (evidence.FileSize.HasValue && actualSize != evidence.FileSize.Value)
            {
                throw new ServiceException(
                    StatusCodes.Status409Conflict,
                    "Uploaded file size does not match the requested size.");
            }

            if (!string.Equals(actualHash, normalizedHash, StringComparison.Ordinal))
            {
                throw new ServiceException(
                    StatusCodes.Status409Conflict,
                    "Uploaded file content does not match the supplied SHA-256 hash.");
            }

            evidence.ContentHash = normalizedHash;
            evidence.IsConfirmed = true;
            evidence.ConfirmedAt = DateTime.UtcNow;
        }

        await _attempts.SaveChangesAsync(ct);

        var downloadUrl = evidence.IsConfirmed
            ? BuildSignedDownloadUrl(
                evidence,
                DateTime.UtcNow.AddMinutes(_storage.DownloadUrlExpiryMinutes))
            : null;

        return AttemptMapper.ToResponse(evidence, downloadUrl);
    }

    public async Task<List<EvidenceResponse>> GetEvidenceByAttemptAsync(
        Guid attemptId,
        Guid callerId,
        string callerRole,
        CancellationToken ct = default)
    {
        EnsureCloudinaryConfigured();

        var attempt = await _attempts.GetAttemptByIdAsync(attemptId, includeEvidence: false, ct)
            ?? throw new ServiceException(StatusCodes.Status404NotFound, "Delivery attempt not found.");

        if (string.Equals(callerRole, "Driver", StringComparison.OrdinalIgnoreCase) && attempt.DriverId != callerId)
        {
            throw new ServiceException(
                StatusCodes.Status403Forbidden,
                "You can only view evidence for your own delivery attempts.");
        }
        else if (string.Equals(callerRole, "Customer", StringComparison.OrdinalIgnoreCase))
        {
            await _ownershipVerifier.EnsureCustomerOwnsShipmentAsync(attempt.ShipmentId, callerId, ct);
        }

        if (attempt.SubmissionStatus == AttemptSubmissionStatus.Draft && attempt.DriverId != callerId && callerRole != "Administrator")
            throw new ServiceException(403, "Unsubmitted evidence is private to the recording driver.");
        var items = await _attempts.GetEvidenceByAttemptIdAsync(attemptId, ct);
        var expiry = DateTime.UtcNow.AddMinutes(_storage.DownloadUrlExpiryMinutes);

        return items.Select(e => AttemptMapper.ToResponse(
            e,
            e.IsConfirmed ? BuildSignedDownloadUrl(e, expiry) : null)).ToList();
    }

    private void EnsureCloudinaryConfigured()
    {
        if (string.IsNullOrWhiteSpace(_storage.CloudName) ||
            string.IsNullOrWhiteSpace(_storage.ApiKey) ||
            string.IsNullOrWhiteSpace(_storage.ApiSecret))
        {
            throw new ServiceException(
                StatusCodes.Status500InternalServerError,
                "Cloudinary evidence storage is not configured. Set EvidenceStorage:CloudName, ApiKey, and ApiSecret.");
        }
    }

    private string BuildSignedDownloadUrl(Evidence evidence, DateTime expiresAtUtc)
    {
        var (resourceType, format, publicId) = ResolveDownloadIdentifier(evidence);
        var nowUnix = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);
        var expiresUnix = new DateTimeOffset(expiresAtUtc).ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);

        var signedParams = new SortedDictionary<string, string>(StringComparer.Ordinal)
        {
            ["attachment"] = "false",
            ["expires_at"] = expiresUnix,
            ["public_id"] = publicId,
            ["timestamp"] = nowUnix,
            ["type"] = DeliveryTypeAuthenticated
        };
        if (!string.IsNullOrEmpty(format))
            signedParams["format"] = format;
        var signature = SignCloudinaryParams(signedParams, _storage.ApiSecret);

        return $"https://api.cloudinary.com/v1_1/{Uri.EscapeDataString(_storage.CloudName)}/{resourceType}/download" +
               $"?api_key={Uri.EscapeDataString(_storage.ApiKey)}" +
               $"&attachment=false" +
               $"&expires_at={expiresUnix}" +
               $"&public_id={Uri.EscapeDataString(publicId)}" +
               (string.IsNullOrEmpty(format) ? string.Empty : $"&format={Uri.EscapeDataString(format)}") +
               $"&signature={signature}" +
               $"&timestamp={nowUnix}" +
               $"&type={DeliveryTypeAuthenticated}";
    }

    private static (string ResourceType, string? Format, string PublicId) ResolveDownloadIdentifier(Evidence evidence)
    {
        // Versioned storage keys carry metadata; the prefix is not part of the Cloudinary public ID.
        if (evidence.ObjectKey.StartsWith("cloudinary:", StringComparison.Ordinal))
        {
            var parts = evidence.ObjectKey.Split(':', 5);
            if (parts.Length != 5 || parts[1] != "v1"
                || parts[2] is not ("image" or "video" or "raw")
                || string.IsNullOrWhiteSpace(parts[4])
                || (parts[2] != "raw" && string.IsNullOrWhiteSpace(parts[3]))
                || parts[3].Any(c => !char.IsAsciiLetterOrDigit(c)))
                throw new ServiceException(StatusCodes.Status502BadGateway, "The evidence storage identifier is invalid.");

            return (parts[2], string.IsNullOrEmpty(parts[3]) ? null : parts[3], parts[4]);
        }

        // Uploads created by this service also use plain public IDs. Keep those compatible.
        var resourceType = ResolveResourceType(evidence.MediaType);
        var format = evidence.MediaType.Trim().ToLowerInvariant() switch
        {
            "image/jpeg" or "image/jpg" => "jpg",
            "image/png" => "png",
            "image/webp" => "webp",
            "image/gif" => "gif",
            "image/avif" => "avif",
            "image/heic" => "heic",
            "image/heif" => "heif",
            "image/tiff" => "tiff",
            "image/svg+xml" => "svg",
            "video/mp4" => "mp4",
            "video/webm" => "webm",
            "video/quicktime" => "mov",
            "audio/mpeg" => "mp3",
            "audio/mp4" => "m4a",
            "audio/webm" => "webm",
            "audio/ogg" => "ogg",
            "audio/wav" or "audio/x-wav" => "wav",
            _ => null
        };
        return (resourceType, format, evidence.ObjectKey);
    }

    internal static string ResolveResourceType(string mediaType)
    {
        if (mediaType.StartsWith("image/", StringComparison.OrdinalIgnoreCase))
            return "image";

        if (mediaType.StartsWith("audio/", StringComparison.OrdinalIgnoreCase) ||
            mediaType.StartsWith("video/", StringComparison.OrdinalIgnoreCase))
            return "video";

        return "raw";
    }

    internal static string SignCloudinaryParams(
        SortedDictionary<string, string> parameters,
        string apiSecret)
    {
        var payload = string.Join("&", parameters.Select(kvp => $"{kvp.Key}={kvp.Value}")) + apiSecret;
        var hashBytes = SHA1.HashData(Encoding.UTF8.GetBytes(payload));
        return Convert.ToHexStringLower(hashBytes);
    }

    private static async Task<(long Size, string Sha256Hex)> ComputeSizeAndSha256Async(
        Stream stream,
        CancellationToken ct)
    {
        using var hasher = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        var buffer = new byte[81920];
        long totalBytes = 0;

        int bytesRead;
        while ((bytesRead = await stream.ReadAsync(buffer, ct)) > 0)
        {
            hasher.AppendData(buffer, 0, bytesRead);
            totalBytes += bytesRead;
        }

        return (totalBytes, Convert.ToHexStringLower(hasher.GetHashAndReset()));
    }

    private static string SanitizeFileName(string fileName)
    {
        var name = Path.GetFileName(fileName.Trim());
        if (string.IsNullOrWhiteSpace(name))
            return "evidence.bin";

        var invalid = Path.GetInvalidFileNameChars();
        var cleaned = new string(name.Select(c => invalid.Contains(c) || char.IsWhiteSpace(c) ? '_' : c).ToArray());
        return cleaned.Length > 100 ? cleaned[..100] : cleaned;
    }
}
