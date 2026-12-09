using System.Globalization;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Docket.Security.Storage;
using IdentityService.Exceptions;
using Microsoft.Extensions.Options;

namespace IdentityService.ProfilePhotos;

public sealed class PrivateProfilePhotos(HttpClient http, IOptions<EvidenceStorageSettings> options)
{
    private EvidenceStorageSettings Storage => options.Value;
    public const long MaximumBytes = 5 * 1024 * 1024;

    public static async Task<string> ValidateAsync(IFormFile file, CancellationToken ct)
    {
        if (file.Length <= 0 || file.Length > MaximumBytes)
            throw new ServiceException(400, "Choose a JPEG, PNG or WebP photo smaller than 5 MB.");
        await using var stream = file.OpenReadStream();
        var bytes = new byte[12];
        var length = await stream.ReadAtLeastAsync(bytes, bytes.Length, throwOnEndOfStream: false, cancellationToken: ct);
        if (length >= 8 && bytes.AsSpan(0, 8).SequenceEqual(new byte[] {137,80,78,71,13,10,26,10})) return "image/png";
        if (length >= 3 && bytes[0] == 255 && bytes[1] == 216 && bytes[2] == 255) return "image/jpeg";
        if (length == 12 && Encoding.ASCII.GetString(bytes, 0, 4) == "RIFF" && Encoding.ASCII.GetString(bytes, 8, 4) == "WEBP") return "image/webp";
        throw new ServiceException(400, "Choose a valid JPEG, PNG or WebP photo. SVG and document files are not supported.");
    }

    private void EnsureConfigured()
    {
        if (string.IsNullOrWhiteSpace(Storage.CloudName) || string.IsNullOrWhiteSpace(Storage.ApiKey) || string.IsNullOrWhiteSpace(Storage.ApiSecret))
            throw new ServiceException(503, "Profile photo storage is not configured. Please try again later.");
    }

    private SortedDictionary<string,string> Fields(string key) => new(StringComparer.Ordinal)
    {
        ["public_id"] = key,
        ["timestamp"] = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture),
        ["type"] = "authenticated"
    };

    public string ObjectKey(Guid userId, string version) => $"{Storage.Folder.Trim('/')}/profile-photos/{userId:D}/{version}";

    public async Task UploadAsync(string key, IFormFile file, string mediaType, CancellationToken ct)
    {
        EnsureConfigured();
        var fields = Fields(key);
        fields["overwrite"] = "false";
        fields["transformation"] = "c_limit,h_512,w_512";
        // Image resources are decoded by Cloudinary rather than storing arbitrary
        // user-supplied bytes as a raw document. Each replacement has a unique key.
        using var form = new MultipartFormDataContent();
        foreach (var pair in fields) form.Add(new StringContent(pair.Value), pair.Key);
        form.Add(new StringContent(Storage.ApiKey), "api_key");
        form.Add(new StringContent(CloudinarySignature.Sign(fields, Storage.ApiSecret)), "signature");
        await using var stream = file.OpenReadStream();
        using var content = new StreamContent(stream);
        content.Headers.ContentType = new MediaTypeHeaderValue(mediaType);
        form.Add(content, "file", "profile-photo");
        using var response = await http.PostAsync($"https://api.cloudinary.com/v1_1/{Uri.EscapeDataString(Storage.CloudName)}/image/upload", form, ct);
        if (!response.IsSuccessStatusCode) throw new ServiceException(503, "Your photo could not be stored. Please try again.");
        using var data = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
        if (data.RootElement.GetProperty("public_id").GetString() != key || data.RootElement.GetProperty("type").GetString() != "authenticated")
            throw new ServiceException(503, "Photo storage returned an unexpected result. Please try again.");
    }

    public async Task<byte[]> ReadAsync(string key, string mediaType, CancellationToken ct)
    {
        EnsureConfigured();
        var fields = Fields(key);
        fields["attachment"] = "false";
        fields["format"] = mediaType switch { "image/png" => "png", "image/webp" => "webp", _ => "jpg" };
        fields["expires_at"] = DateTimeOffset.UtcNow.AddMinutes(1).ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);
        var query = fields.Select(pair => Uri.EscapeDataString(pair.Key) + "=" + Uri.EscapeDataString(pair.Value))
            .Concat(new[] { "api_key=" + Uri.EscapeDataString(Storage.ApiKey), "signature=" + CloudinarySignature.Sign(fields, Storage.ApiSecret) });
        using var response = await http.GetAsync($"https://api.cloudinary.com/v1_1/{Uri.EscapeDataString(Storage.CloudName)}/image/download?{string.Join("&", query)}", ct);
        if (!response.IsSuccessStatusCode) throw new ServiceException(503, "Your profile photo is temporarily unavailable.");
        return await response.Content.ReadAsByteArrayAsync(ct);
    }

    public async Task DeleteAsync(string key)
    {
        EnsureConfigured();
        var fields = Fields(key);
        using var form = new FormUrlEncodedContent(fields.Concat(new[] {
            new KeyValuePair<string,string>("api_key", Storage.ApiKey),
            new("signature", CloudinarySignature.Sign(fields, Storage.ApiSecret))
        }));
        using var response = await http.PostAsync($"https://api.cloudinary.com/v1_1/{Uri.EscapeDataString(Storage.CloudName)}/image/destroy", form);
        response.EnsureSuccessStatusCode();
    }
}
