using System.Security.Cryptography;
using System.Text;
namespace Docket.Security.Storage;
public static class CloudinarySignature
{
    public static string Sign(SortedDictionary<string,string> parameters,string secret)
    {
        var payload=string.Join("&",parameters.Select(p=>$"{p.Key}={p.Value}"))+secret;
        return Convert.ToHexStringLower(SHA1.HashData(Encoding.UTF8.GetBytes(payload)));
    }
}
