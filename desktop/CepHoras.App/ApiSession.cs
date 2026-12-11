using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace CepHoras.App;

internal sealed class ApiSession : IDisposable
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly HttpClient http;
    private readonly ProtectedJsonFile store;
    private readonly SemaphoreSlim gate = new(1, 1);
    private string? accessToken;
    private string? refreshToken;
    private DateTimeOffset accessExpires;
    internal Guid? UserId { get; private set; }
    internal string? DisplayName { get; private set; }
    internal string StorageKey { get; }
    internal int? LastHttpStatus { get; private set; }

    internal ApiSession(Uri api, string directory, HttpMessageHandler? handler = null)
    {
        if (api.Scheme != Uri.UriSchemeHttps && (api.Scheme != Uri.UriSchemeHttp || !api.IsLoopback))
            throw new ArgumentException("A API exige HTTPS ou HTTP em loopback.", nameof(api));
        http = new HttpClient(handler ?? new HttpClientHandler { AllowAutoRedirect = false }) { BaseAddress = api, Timeout = TimeSpan.FromSeconds(30) };
        Directory.CreateDirectory(directory);
        StorageKey = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(api.GetLeftPart(UriPartial.Authority))));
        store = new ProtectedJsonFile(Path.Combine(directory, StorageKey + ".session"), Convert.FromHexString(StorageKey));
    }

    internal async Task<bool> RestoreAsync()
    {
        await gate.WaitAsync();
        try
        {
            if (!store.Exists) return false;
            StoredSession? saved;
            try { saved = await store.ReadAsync<StoredSession>(); }
            catch (Exception error) when (error is CryptographicException or JsonException or IOException) { Clear(); return false; }
            if (saved is null || saved.ExpiresAt <= DateTimeOffset.UtcNow) { Clear(); return false; }
            refreshToken = saved.Token;
            UserId = saved.UserId;
            DisplayName = saved.DisplayName;
            await RefreshUnsafe();
            return true;
        }
        finally { gate.Release(); }
    }

    internal async Task LoginAsync(string email, string password)
    {
        await gate.WaitAsync();
        try
        {
            Clear();
            var response = await SendAsync(HttpMethod.Post, "/auth/login", new { email = email.Trim(), password, client = new { type = "cep-horas-desktop", version = "1.0.0" } });
            await AcceptAsync(response);
        }
        finally { gate.Release(); }
    }

    internal async Task<JsonElement> GetAsync(string path)
    {
        var token = await AccessAsync();
        try { return await SendAsync(HttpMethod.Get, path, null, token); }
        catch (HttpRequestException error) when (error.StatusCode == System.Net.HttpStatusCode.Unauthorized)
        {
            token = await AccessAsync(token);
            return await SendAsync(HttpMethod.Get, path, null, token);
        }
    }

    internal async Task<JsonElement> PostAsync(string path, object? body = null)
    {
        // An uncertain write is never replayed, including after HTTP 401.
        return await SendAsync(HttpMethod.Post, path, body, await AccessAsync());
    }

    internal async Task DeleteAsync(string path) =>
        await SendAsync(HttpMethod.Delete, path, null, await AccessAsync());

    internal async Task LogoutAsync()
    {
        await gate.WaitAsync();
        try
        {
            var token = refreshToken;
            Clear(); // Local session is revoked even when the network request fails.
            if (token is not null) await SendAsync(HttpMethod.Post, "/auth/logout", new { refreshToken = token });
        }
        finally { gate.Release(); }
    }

    private async Task<string> AccessAsync(string? rejected = null)
    {
        await gate.WaitAsync();
        try
        {
            if (refreshToken is null) throw new UnauthorizedAccessException("Entre na sua conta.");
            if (accessToken is null || accessExpires <= DateTimeOffset.UtcNow.AddSeconds(30) || accessToken == rejected)
                await RefreshUnsafe();
            return accessToken!;
        }
        finally { gate.Release(); }
    }

    private async Task RefreshUnsafe()
    {
        var token = refreshToken ?? throw new UnauthorizedAccessException("Sessão expirada.");
        refreshToken = null;
        await store.WriteAsync<object?>(null); // Durable barrier before rotating the token.
        try { await AcceptAsync(await SendAsync(HttpMethod.Post, "/auth/refresh", new { refreshToken = token })); }
        catch { Clear(); throw; }
    }

    private async Task AcceptAsync(JsonElement result)
    {
        var access = result.GetProperty("accessToken").GetString();
        var refresh = result.GetProperty("refreshToken").GetString();
        var accessEnd = result.GetProperty("accessTokenExpiresAt").GetDateTimeOffset();
        var refreshEnd = result.GetProperty("refreshTokenExpiresAt").GetDateTimeOffset();
        var user = result.GetProperty("user");
        var userId = user.GetProperty("id").GetGuid();
        var name = user.TryGetProperty("displayName", out var value) ? value.GetString() : null;
        if (string.IsNullOrEmpty(access) || string.IsNullOrEmpty(refresh) || accessEnd <= DateTimeOffset.UtcNow || refreshEnd <= DateTimeOffset.UtcNow)
            throw new JsonException("Resposta de sessão inválida.");
        await store.WriteAsync(new StoredSession(refresh, refreshEnd, userId, name));
        accessToken = access;
        refreshToken = refresh;
        accessExpires = accessEnd;
        UserId = userId;
        DisplayName = name;
    }

    private async Task<JsonElement> SendAsync(HttpMethod method, string path, object? body = null, string? token = null)
    {
        if (!ApiPaths.Allows(method, path)) throw new ArgumentException("Rota não permitida.", nameof(path));
        using var request = new HttpRequestMessage(method, "/api/v1" + path);
        if (body is not null) request.Content = JsonContent.Create(body, options: Json);
        if (token is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead);
        LastHttpStatus = (int)response.StatusCode;
        if (response.StatusCode == System.Net.HttpStatusCode.TooManyRequests)
        {
            var seconds = response.Headers.RetryAfter?.Delta?.TotalSeconds;
            throw new ApiRateLimitException(seconds is null ? null : Math.Max(1, (int)Math.Ceiling(seconds.Value)));
        }
        if (!response.IsSuccessStatusCode) throw new HttpRequestException($"API retornou {(int)response.StatusCode}.", null, response.StatusCode);
        var content = await response.Content.ReadAsStringAsync();
        if (string.IsNullOrWhiteSpace(content)) return default;
        using var document = JsonDocument.Parse(content);
        return document.RootElement.Clone();
    }

    private void Clear()
    {
        accessToken = null; refreshToken = null; UserId = null; DisplayName = null;
        store.Delete();
    }

    public void Dispose() { http.Dispose(); gate.Dispose(); }
    private sealed record StoredSession(string Token, DateTimeOffset ExpiresAt, Guid UserId, string? DisplayName);
}

internal sealed class ApiRateLimitException(int? seconds) : Exception(seconds is null ? "Tente novamente em alguns instantes." : $"Tente em {seconds} s.")
{
    internal int? Seconds => seconds;
}

internal static class ApiPaths
{
    internal static bool Allows(HttpMethod method, string path)
    {
        if (path.Contains('\\') || path.Contains('#') || path.Contains("//", StringComparison.Ordinal)) return false;
        if (method == HttpMethod.Post && path is "/auth/login" or "/auth/refresh" or "/auth/logout" or
            "/me/notifications/received" or "/me/notifications/read-all" or "/me/time-control/refresh" or
            "/me/time-control/punch-justifications") return true;
        if (method == HttpMethod.Get && path is "/me/notifications?page=1&pageSize=10" or
            "/me/time-control/punch-justifications" or "/me/time-control/overview?period=daily") return true;
        if (method == HttpMethod.Get && Regex.IsMatch(path, @"^/me/time-control/days\?from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}$")) return true;
        if (method == HttpMethod.Delete && path.StartsWith("/me/time-control/punch-justifications/", StringComparison.Ordinal))
            return Guid.TryParse(path["/me/time-control/punch-justifications/".Length..], out _);
        if (method == HttpMethod.Get && Regex.IsMatch(path, @"^/me/notifications\?(pendingOnly=true&)?page=[1-9][0-9]*&pageSize=(10|100)$")) return true;
        if (method == HttpMethod.Post && path.StartsWith("/me/notifications/", StringComparison.Ordinal) && path.EndsWith("/read", StringComparison.Ordinal))
            return Guid.TryParse(path[18..^5], out _);
        return false;
    }
}
