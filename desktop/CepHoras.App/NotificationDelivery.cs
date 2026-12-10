using System.Text.Json;

namespace CepHoras.App;

internal sealed record Notice(Guid Id, string Message, DateTimeOffset CreatedAt, bool Read, bool HasIssues = false, DateOnly? Day = null);

internal sealed class NotificationDelivery(ApiSession session, string directory)
{
    private readonly SemaphoreSlim gate = new(1, 1);

    internal async Task<IReadOnlyList<Notice>> RecentAsync()
    {
        var result = await session.GetAsync("/me/notifications?page=1&pageSize=10");
        return Parse(result);
    }

    internal async Task PollAsync(Action<Notice> show)
    {
        if (session.UserId is not { } user || !await gate.WaitAsync(0)) return;
        try
        {
            var file = new ProtectedJsonFile(Path.Combine(directory, $"{session.StorageKey}.{user:N}.notices"));
            var known = file.Exists ? await file.ReadAsync<HashSet<Guid>>() ?? [] : [];
            var pending = new List<Notice>();
            for (var page = 1; ; page++)
            {
                var result = await session.GetAsync($"/me/notifications?pendingOnly=true&page={page}&pageSize=100");
                var items = Parse(result);
                pending.AddRange(items);
                if (items.Count == 0 || page * 100 >= result.GetProperty("total").GetInt64()) break;
            }
            if (session.UserId != user) return;
            var fresh = pending.Where(n => !known.Contains(n.Id)).ToArray();
            if (pending.Count > 0)
            {
                known.UnionWith(pending.Select(n => n.Id));
                await file.WriteAsync(known); // Persist before acknowledgement and display.
                if (session.UserId == user)
                    foreach (var notice in fresh) show(notice);
                foreach (var ids in pending.Select(n => n.Id).Chunk(100))
                {
                    if (session.UserId != user) return;
                    await session.PostAsync("/me/notifications/received", new { ids });
                }
            }
        }
        finally { gate.Release(); }
    }

    internal async Task MarkAllReadAsync()
    {
        await session.PostAsync("/me/notifications/read-all");
    }

    private static IReadOnlyList<Notice> Parse(JsonElement response)
    {
        if (response.ValueKind != JsonValueKind.Object || !response.TryGetProperty("items", out var items) || items.ValueKind != JsonValueKind.Array)
            return [];
        return items.EnumerateArray().Select(item => new Notice(
            item.GetProperty("id").GetGuid(),
            item.TryGetProperty("message", out var message) ? message.GetString() ?? "Aviso" : "Aviso",
            item.GetProperty("createdAt").GetDateTimeOffset(),
            item.TryGetProperty("readAt", out var readAt) && readAt.ValueKind != JsonValueKind.Null,
            item.TryGetProperty("analysis", out var analysis) && analysis.ValueKind == JsonValueKind.Object &&
            analysis.TryGetProperty("hasIssues", out var hasIssues) && hasIssues.ValueKind == JsonValueKind.True,
            NoticeDay(item))).ToArray();
    }

    private static DateOnly? NoticeDay(JsonElement item)
    {
        if (!item.TryGetProperty("analysis", out var analysis) || analysis.ValueKind != JsonValueKind.Object) return null;
        DateOnly? first = null;
        if (analysis.TryGetProperty("days", out var days) && days.ValueKind == JsonValueKind.Array)
            foreach (var day in days.EnumerateArray())
                if (day.TryGetProperty("day", out var date) && DateOnly.TryParse(date.GetString(), out var parsed))
                {
                    first ??= parsed;
                    if (day.TryGetProperty("issues", out var issues) && issues.ValueKind == JsonValueKind.Array && issues.GetArrayLength() > 0)
                        return parsed;
                }
        if (first is not null) return first;
        return analysis.TryGetProperty("from", out var from) && DateOnly.TryParse(from.GetString(), out var fallback) ? fallback : null;
    }
}
