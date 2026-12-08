using Docket.Security.Storage;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;
namespace IdentityService.Onboarding;

public sealed class PrivateDriverDocuments(HttpClient http, IOptions<EvidenceStorageSettings> settings)
{
    private EvidenceStorageSettings Storage => settings.Value;
    private void EnsureConfigured()
    {
        if (string.IsNullOrWhiteSpace(Storage.CloudName) || string.IsNullOrWhiteSpace(Storage.ApiKey) || string.IsNullOrWhiteSpace(Storage.ApiSecret))
            throw new InvalidOperationException("Private document storage is not configured.");
    }
    private string Sign(SortedDictionary<string,string> values) => Docket.Security.Storage.CloudinarySignature.Sign(values,Storage.ApiSecret);
    public static async Task<string> ValidateAsync(IFormFile file, CancellationToken ct)
    {
        if (file.Length is <=0 or >5*1024*1024) throw new IdentityService.Exceptions.ServiceException(400,"Each document must be between 1 byte and 5 MB.");
        await using var stream=file.OpenReadStream();
        var head=new byte[12]; var length=await stream.ReadAsync(head,ct);
        if (length>=8 && head.AsSpan(0,8).SequenceEqual(new byte[]{137,80,78,71,13,10,26,10})) return "image/png";
        if (length>=3 && head[0]==255 && head[1]==216 && head[2]==255) return "image/jpeg";
        if (length>=5 && Encoding.ASCII.GetString(head,0,5)=="%PDF-") return "application/pdf";
        throw new IdentityService.Exceptions.ServiceException(400,"Documents must be PDF, JPEG or PNG files.");
    }
    public string ObjectKey(Guid id,string kind) => $"{Storage.Folder.Trim('/')}/driver-applications/{id}/{kind}";
    public async Task<string> UploadAsync(Guid id,string kind,IFormFile file,string mediaType,CancellationToken ct)
    {
        EnsureConfigured();
        var key=ObjectKey(id,kind);
        var fields=new SortedDictionary<string,string>(StringComparer.Ordinal) {
            ["public_id"]=key,["timestamp"]=DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture),
            ["type"]="authenticated",["overwrite"]="false" };
        using var form=new MultipartFormDataContent();
        foreach(var p in fields) form.Add(new StringContent(p.Value),p.Key);
        form.Add(new StringContent(Sign(fields)),"signature"); form.Add(new StringContent(Storage.ApiKey),"api_key");
        await using var stream=file.OpenReadStream(); var content=new StreamContent(stream);
        content.Headers.ContentType=new System.Net.Http.Headers.MediaTypeHeaderValue(mediaType);
        form.Add(content,"file",kind);
        using var response=await http.PostAsync($"https://api.cloudinary.com/v1_1/{Uri.EscapeDataString(Storage.CloudName)}/raw/upload",form,ct);
        if(!response.IsSuccessStatusCode) throw new IdentityService.Exceptions.ServiceException(503,"Document storage is temporarily unavailable. Please retry the same application.");
        using var data=JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
        if(data.RootElement.GetProperty("type").GetString()!="authenticated" || data.RootElement.GetProperty("public_id").GetString()!=key)
            throw new InvalidOperationException("Document storage returned an unexpected object.");
        return key;
    }
    public async Task<(byte[] Content,string MediaType)> ReadAsync(string key,string mediaType,CancellationToken ct)
    {
        EnsureConfigured();
        var fields=new SortedDictionary<string,string>(StringComparer.Ordinal){
            ["attachment"]="false",["expires_at"]=DateTimeOffset.UtcNow.AddMinutes(1).ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture),
            ["public_id"]=key,["timestamp"]=DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture),["type"]="authenticated"};
        var url=$"https://api.cloudinary.com/v1_1/{Uri.EscapeDataString(Storage.CloudName)}/raw/download?"+string.Join("&",fields.Select(p=>Uri.EscapeDataString(p.Key)+"="+Uri.EscapeDataString(p.Value)))+"&api_key="+Uri.EscapeDataString(Storage.ApiKey)+"&signature="+Sign(fields);
        using var response=await http.GetAsync(url,ct);
        if(!response.IsSuccessStatusCode) throw new IdentityService.Exceptions.ServiceException(503,"Document preview is temporarily unavailable.");
        return (await response.Content.ReadAsByteArrayAsync(ct),mediaType);
    }
    public async Task DeleteAsync(string key)
    {
        if(string.IsNullOrEmpty(key)) return;
        var fields=new SortedDictionary<string,string>(StringComparer.Ordinal){["public_id"]=key,["timestamp"]=DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture),["type"]="authenticated"};
        using var form=new FormUrlEncodedContent(fields.Concat(new[]{new KeyValuePair<string,string>("api_key",Storage.ApiKey),new("signature",Sign(fields))}));
        using var response=await http.PostAsync($"https://api.cloudinary.com/v1_1/{Uri.EscapeDataString(Storage.CloudName)}/raw/destroy",form);
        response.EnsureSuccessStatusCode();
    }
}
