namespace CepHoras.App;

internal static class ApiAddress
{
    internal static Uri Resolve()
    {
#if DEBUG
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
}
