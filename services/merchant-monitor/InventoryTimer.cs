using Azure.Core;
using Azure.Identity;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Microsoft.Agents.AI;
using Microsoft.Extensions.AI;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Runtime.CompilerServices;
namespace MerchantOS.Monitor;

public sealed class InventoryTimer(IMonitorStore store,IReadOnlyStockSource source,IExceptionSummarizer summarizer,
    IConfiguration config,ILogger<InventoryTimer> log)
{
    [Function("InventoryMonitor")]
    public async Task Run([TimerTrigger("0 */15 * * * *",RunOnStartup=false)] TimerInfo timer,CancellationToken ct)
    {
        if(!config.GetValue<bool>("Monitoring:Enabled")){
            log.LogInformation("Protected monitoring is disabled pending an approved POS service identity.");return;
        }
        // The registered source always rejects access until an approved identity adapter is implemented.
        try {await new InventoryMonitor(source,store,summarizer,config.GetValue<int?>("Monitoring:Threshold")??5).Run(ct);}
        catch(Exception ex)when(!ct.IsCancellationRequested){
            log.LogError("Inventory monitoring failed with {ErrorType}",ex.GetType().Name);throw;
        }
    }
}
public sealed class UnapprovedStockSource : IReadOnlyStockSource
{
    public Task<IReadOnlyList<StockItem>> Read(CancellationToken ct)=>
        throw new UnauthorizedAccessException("An approved read-only POS service identity is required.");
}
public sealed class AgentSummarizer : IExceptionSummarizer
{
    public async Task<string> Summarize(StockItem item,int threshold,CancellationToken ct)
    {
        // Local deterministic provider. No business data leaves the process.
        var agent=new SummaryChatClient(item.Stock,threshold).AsAIAgent(name:"InventorySummary");
        var result=await agent.RunAsync($"Stock {item.Stock}; threshold {threshold}. Operator review required.",cancellationToken:ct);
        return result.Text;
    }
    sealed class SummaryChatClient(int stock,int threshold) : IChatClient
    {
        public Task<ChatResponse> GetResponseAsync(IEnumerable<ChatMessage> messages,ChatOptions? options=null,CancellationToken cancellationToken=default)
            =>Task.FromResult(new ChatResponse(new ChatMessage(ChatRole.Assistant,FormattableString.Invariant($"Stock {stock} is at or below threshold {threshold}. Review demand and supplier lead time."))));
        public async IAsyncEnumerable<ChatResponseUpdate> GetStreamingResponseAsync(IEnumerable<ChatMessage> messages,ChatOptions? options=null,[EnumeratorCancellation] CancellationToken cancellationToken=default){
            foreach(var update in (await GetResponseAsync(messages,options,cancellationToken)).ToChatResponseUpdates())yield return update;
        }
        public object? GetService(Type type,object? key=null)=>type.IsInstanceOfType(this)?this:null;
        public void Dispose(){}
    }
}
public sealed class BlobMonitorStore(IConfiguration config) : IMonitorStore
{
    async Task<(HttpClient,Uri)> Client(CancellationToken ct)
    {
        var uri=new Uri(config["Monitoring:StateBlobUri"]??throw new InvalidOperationException("State blob required."));
        if(uri.Scheme!="https"||uri.UserInfo.Length!=0||uri.Query.Length!=0)throw new InvalidOperationException("HTTPS blob URI required.");
        var token=await new ManagedIdentityCredential().GetTokenAsync(new TokenRequestContext(["https://storage.azure.com/.default"]),ct);
        var http=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false}){Timeout=TimeSpan.FromSeconds(15)};
        http.DefaultRequestHeaders.Authorization=new("Bearer",token.Token);
        http.DefaultRequestHeaders.TryAddWithoutValidation("x-ms-version","2023-11-03");
        http.DefaultRequestHeaders.TryAddWithoutValidation("x-ms-date",DateTimeOffset.UtcNow.ToString("R"));
        return (http,uri);
    }
    public async Task<StateVersion> Read(CancellationToken ct){
        var (http,uri)=await Client(ct);using(http)using(var res=await http.GetAsync(uri,ct)){
            if(res.StatusCode==HttpStatusCode.NotFound)return new(MonitorState.Empty(),null);
            res.EnsureSuccessStatusCode();
            return new((await res.Content.ReadFromJsonAsync<MonitorState>(cancellationToken:ct))!,res.Headers.ETag?.ToString()
                ??throw new InvalidOperationException("Missing blob ETag."));
        }
    }
    public async Task<bool> Write(MonitorState state,string? etag,CancellationToken ct){
        var (http,uri)=await Client(ct);using(http)using(var req=new HttpRequestMessage(HttpMethod.Put,uri)){
            req.Content=JsonContent.Create(state);
            req.Headers.TryAddWithoutValidation("x-ms-blob-type","BlockBlob");
            req.Headers.TryAddWithoutValidation(etag is null?"If-None-Match":"If-Match",etag??"*");
            using var res=await http.SendAsync(req,ct);
            if(res.StatusCode is HttpStatusCode.PreconditionFailed or HttpStatusCode.Conflict)return false;
            res.EnsureSuccessStatusCode();return true;
        }
    }
}
