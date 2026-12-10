using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;

namespace CepHoras.App;

internal static class ApiAddress
{
    internal static Uri Resolve()
    {
#if CEP_LOCAL
        return new Uri("https://localhost:18080");
#elif DEBUG
        var configured = Environment.GetEnvironmentVariable("CEP_API_URL");
        if (!string.IsNullOrWhiteSpace(configured))
        {
            if (!Uri.TryCreate(configured, UriKind.Absolute, out var uri) ||
                (uri.Scheme != Uri.UriSchemeHttps && (uri.Scheme != Uri.UriSchemeHttp || !uri.IsLoopback)))
                throw new InvalidOperationException("CEP_API_URL deve usar HTTPS ou HTTP em loopback.");
            return uri;
        }
        return new Uri("http://127.0.0.1:8080");
#else
        return new Uri("https://api.cep.lat");
#endif
    }

    /// <summary>Somente na variante local: confia exclusivamente no certificado do Docker local, fixado por SHA-256.</summary>
    internal static HttpMessageHandler? CreateHandler()
    {
#if CEP_LOCAL
        var pinned = typeof(ApiAddress).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>()
            .FirstOrDefault(x => x.Key == "CepLocalCertSha256")?.Value?.Replace(":", "", StringComparison.Ordinal);
        if (string.IsNullOrWhiteSpace(pinned)) throw new InvalidOperationException("Variante local sem certificado fixado.");
        return new HttpClientHandler
        {
            AllowAutoRedirect = false,
            ServerCertificateCustomValidationCallback = (_, certificate, _, _) =>
                certificate is not null &&
                string.Equals(Convert.ToHexString(SHA256.HashData(certificate.RawData)), pinned, StringComparison.OrdinalIgnoreCase),
        };
#else
        return null;
#endif
    }
}
