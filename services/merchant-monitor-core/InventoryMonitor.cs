using System.Diagnostics;
using System.Text.Json;
namespace MerchantOS.Monitor;

public sealed record StockItem(string Id,int Stock);
public sealed record Alert(string ItemId,int Stock,string Summary,string CorrelationId,DateTimeOffset Time);
public sealed record Execution(string CorrelationId,DateTimeOffset Time,string Outcome,int Attempts);
public sealed record MonitorState(Dictionary<string,Alert> Active,List<Execution> History)
{
    public static MonitorState Empty()=>new([],[]);
}
public sealed record StateVersion(MonitorState State,string? ETag);
public interface IReadOnlyStockSource { Task<IReadOnlyList<StockItem>> Read(CancellationToken ct); }
public interface IMonitorStore {
    Task<StateVersion> Read(CancellationToken ct);
    Task<bool> Write(MonitorState state,string? etag,CancellationToken ct);
}
public interface IExceptionSummarizer { Task<string> Summarize(StockItem item,int threshold,CancellationToken ct); }

public sealed class InventoryMonitor(IReadOnlyStockSource source,IMonitorStore store,IExceptionSummarizer summarizer,int threshold)
{
    static readonly ActivitySource Traces=new("MerchantOS.Monitor");
    public async Task Run(CancellationToken ct)
    {
        if(threshold is <0 or >1000)throw new InvalidOperationException("Invalid threshold.");
        using var trace=Traces.StartActivity("inventory.check");
        var correlation=Guid.NewGuid().ToString();var now=DateTimeOffset.UtcNow;int attempts=0;
        trace?.SetTag("merchantos.correlation_id",correlation);
        IReadOnlyList<StockItem>? items=null;
        try {
            for(int i=0;i<3;i++){
                attempts++;
                try {items=await source.Read(ct);break;}
                catch(HttpRequestException ex)when(i<2 && (ex.StatusCode is null || (int)ex.StatusCode>=500 || ex.StatusCode==System.Net.HttpStatusCode.TooManyRequests)){await Task.Delay(TimeSpan.FromMilliseconds(100*(i+1)),ct);}
            }
            if(items is null)throw new InvalidOperationException("No stock evidence.");
            if(items.Select(x=>x.Id).Distinct().Count()!=items.Count)throw new InvalidOperationException("Duplicate stock identifiers.");
            for(int conflict=0;conflict<3;conflict++){
                var version=await store.Read(ct);
                var state=version.State;
                var active=new Dictionary<string,Alert>(state.Active);
                var present=items.Select(x=>x.Id).ToHashSet(StringComparer.Ordinal);
                foreach(var id in active.Keys.Where(id=>!present.Contains(id)).ToArray())active.Remove(id);
                foreach(var item in items){
                    if(item.Stock>threshold){active.Remove(item.Id);continue;}
                    if(active.ContainsKey(item.Id))continue;
                    var summary=await summarizer.Summarize(item,threshold,ct);
                    active[item.Id]=new(item.Id,item.Stock,summary,correlation,now);
                }
                var history=state.History.Append(new(correlation,now,"completed",attempts)).TakeLast(100).ToList();
                if(await store.Write(new(active,history),version.ETag,ct))return;
            }
            throw new InvalidOperationException("Concurrent monitor updates.");
        } catch(OperationCanceledException)when(ct.IsCancellationRequested){throw;}
        catch {
            // Best effort history. Preserve the original failure when storage is unavailable.
            try {
                var version=await store.Read(ct);
                var history=version.State.History.Append(new(correlation,now,"failed",attempts)).TakeLast(100).ToList();
                await store.Write(new(version.State.Active,history),version.ETag,ct);
            }catch(Exception)when(!ct.IsCancellationRequested){}
            throw;
        }
    }
}
public sealed class MemoryMonitorStore : IMonitorStore
{
    readonly object gate=new();MonitorState state=MonitorState.Empty();int version;
    public Task<StateVersion> Read(CancellationToken ct){lock(gate)return Task.FromResult(new StateVersion(
        JsonSerializer.Deserialize<MonitorState>(JsonSerializer.Serialize(state))!,version.ToString()));}
    public Task<bool> Write(MonitorState next,string? etag,CancellationToken ct){lock(gate){
        if(etag!=version.ToString())return Task.FromResult(false);
        state=next;version++;return Task.FromResult(true);
    }}
}
